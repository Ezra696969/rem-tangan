"use client";
import { useCallback, useEffect, useState } from "react";
import { ChevronDown, LoaderCircle, TriangleAlert } from "lucide-react";
import type { AgentEvaluateResponse, AgentTarget, DestinationType, Role, SyntheticSource, ToolCall } from "@/lib/types";
import { api, ApiError } from "@/lib/api";
import { destinationLabel, verdictLabel, verdictTone } from "@/lib/format";
import { cn } from "@/lib/utils";
import ProposalView from "./ProposalView";
import { Button, EmptyState, JsonView, Note, Panel, PanelHeader, Segmented, Status } from "./ui";

type Mode = "target" | "page";
const GROUPS: DestinationType[] = ["QRIS_MERCHANT", "BANK_ACCOUNT"];

/** Langkah agen dalam kalimat biasa. Data mentahnya tetap bisa dibuka. */
function describeStep(tc: ToolCall): string {
  const input = tc.input as Record<string, string>;
  const out = tc.output as Record<string, unknown>;
  if (out.error) return `Langkah gagal: ${String(out.error)}`;
  switch (tc.tool_name) {
    case "search_pages": return `Mencari “${input.query}”, ketemu ${String(out.count)} halaman`;
    case "read_page": return `Membaca ${input.doc_id}: ${String(out.title)}`;
    case "check_past_decisions": return out.found ? `Mengecek catatan lama ${String(out.destination)}: sudah ada` : `Mengecek catatan lama ${String(out.destination)}: belum ada`;
    case "propose_destination": return out.accepted ? `Mengusulkan ${String(out.destination)} ke peninjau` : "Usulan ditolak pengecekan sistem, AI harus memperbaiki";
    case "finish_without_proposal": return out.accepted ? "Selesai tanpa usulan" : "Belum boleh menyimpulkan";
    default: return tc.tool_name;
  }
}

export default function AgentLabTab({ role, notify, onDone, onOpenReviews }: {
  role: Role; notify: (m: string, ok?: boolean) => void; onDone: () => void; onOpenReviews: () => void;
}) {
  const [sources, setSources] = useState<SyntheticSource[]>([]);
  const [targets, setTargets] = useState<AgentTarget[]>([]);
  const [loadError, setLoadError] = useState(false);
  const [mode, setMode] = useState<Mode>("target");
  const [target, setTarget] = useState("ID-SIM-2001");
  const [page, setPage] = useState("HAL-03");
  const [running, setRunning] = useState<string | null>(null);
  const [result, setResult] = useState<AgentEvaluateResponse | null>(null);
  const [openStep, setOpenStep] = useState<number | null>(null);

  const load = useCallback(async () => {
    try { const r = await api.getSyntheticSources(role); setSources(r.sources); setTargets(r.targets); setLoadError(false); }
    catch { setLoadError(true); }
  }, [role]);
  useEffect(() => { load(); }, [load]);

  const subject = mode === "page" ? page : target;

  async function run() {
    setRunning(subject); setResult(null); setOpenStep(null);
    try {
      const res = await api.evaluateAgent(mode === "page" ? { doc_id: page } : { account_number: target }, role);
      setResult(res);
      notify(`Penyelidikan ${subject} selesai${res.fallback_reason ? " dengan mode cadangan" : ""}.`);
      onDone();
    } catch (e) { notify(e instanceof ApiError ? e.message : "Penyelidikan gagal. Coba lagi.", false); }
    finally { setRunning(null); }
  }

  const rowCls = (selected: boolean) => cn("block w-full rounded-[10px] px-3 py-2.5 text-start transition-colors hover:bg-raised", selected && "bg-raised");
  const sentToReview = result?.proposals.some(p => p.outcome === "SENT_TO_REVIEW");

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-6 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
      <Panel>
        <PanelHeader title="Mulai dari mana?" sub="Semua halaman, nama, dan nomor di sini fiktif" />
        <Segmented<Mode> label="Titik awal penyelidikan" value={mode} onChange={setMode} className="flex"
          options={[{ value: "target", label: "Rekening atau QRIS" }, { value: "page", label: "Halaman web" }]} />

        <div role="group" tabIndex={0} aria-label={mode === "target" ? "Daftar tujuan" : "Daftar halaman"} className="-mx-3 mt-4 max-h-[400px] overflow-y-auto overscroll-contain rounded-[10px]">
          {loadError ? (
            <div className="px-3"><EmptyState title="Halaman contoh belum bisa dimuat" action={<Button size="sm" onClick={load}>Muat lagi</Button>}>Cek sambungan ke server.</EmptyState></div>
          ) : mode === "target" ? GROUPS.map(type => (
            <div key={type} className="mb-4 last:mb-0">
              <p className="mb-1 px-3 text-[13px] text-ink-3">{destinationLabel[type]}</p>
              {targets.filter(t => t.destination_type === type).map(t => (
                <button key={t.destination} type="button" aria-pressed={target === t.destination} onClick={() => setTarget(t.destination)} className={rowCls(target === t.destination)}>
                  <span className="flex flex-wrap items-baseline justify-between gap-x-3">
                    <span className="min-w-0 break-words font-medium">{t.name}</span>
                    <span className="font-mono text-[13px] text-ink-2">{t.destination}</span>
                  </span>
                </button>
              ))}
            </div>
          )) : sources.map(s => (
            <button key={s.doc_id} type="button" aria-pressed={page === s.doc_id} onClick={() => setPage(s.doc_id)} className={rowCls(page === s.doc_id)}>
              <span className="flex items-baseline justify-between gap-3">
                <span className="min-w-0 break-words font-medium">{s.title}</span>
                <span className="flex-none font-mono text-[13px] text-ink-2">{s.doc_id}</span>
              </span>
              <span className={cn("mt-1 block whitespace-pre-wrap break-words text-[13px] text-ink-2", page !== s.doc_id && "line-clamp-2")}>{s.raw_text}</span>
            </button>
          ))}
        </div>

        <Button variant="primary" size="lg" disabled={!!running || targets.length === 0} onClick={run} className="mt-5 w-full">
          {running ? `Menyelidiki ${running}…` : `Selidiki ${subject}`}
        </Button>
      </Panel>

      <Panel>
        <PanelHeader
          title="Hasil penyelidikan"
          sub={result ? `${result.account_number ? `${result.account_number}, ` : ""}${result.run_mode === "gemini" ? result.model_name : "mode cadangan tanpa AI"}, ${(result.duration_ms / 1000).toLocaleString("id-ID", { maximumFractionDigits: 1 })} detik` : undefined}
          action={result && result.proposals.length === 0 && <Status tone={verdictTone[result.verdict]}>{verdictLabel[result.verdict]}</Status>}
        />
        <div aria-live="polite">
          {running && (
            <div className="flex items-start gap-3 text-ink-2">
              <LoaderCircle className="mt-0.5 h-[18px] w-[18px] flex-none animate-spin" />
              <p>AI sedang mencari dan membaca halaman. Biasanya belasan detik, bisa sampai dua menit kalau antrean Gemini penuh. Kamu boleh membuka layar lain sambil menunggu.</p>
            </div>
          )}
          {!result && !running && (
            <EmptyState title="Belum ada penyelidikan">Pilih titik awal, lalu tekan Selidiki. AI akan membaca halaman contoh, mencocokkan nomornya, dan mengirim usulan ke peninjau.</EmptyState>
          )}
          {result && (
            <div>
              {result.fallback_reason && (
                <Note tone="bad" icon={<TriangleAlert className="h-[18px] w-[18px]" />} className="mb-5">
                  <p className="font-medium">AI tidak dipakai kali ini</p>
                  <p className="mt-1">{result.fallback_reason} Hasil di bawah memakai aturan kata kunci sederhana, jadi lebih mudah keliru.</p>
                </Note>
              )}
              <p className="max-w-[70ch] break-words text-[15px] leading-[22px]">{result.summary}</p>
              {result.proposals.map(p => <div key={p.destination} className="mt-6 border-t border-line pt-6"><ProposalView proposal={p} /></div>)}
              {sentToReview && <Button onClick={onOpenReviews} className="mt-4">Buka antrean peninjauan</Button>}
            </div>
          )}
        </div>

        {result && (
          <div className="mt-6 border-t border-line pt-6">
            <h3 className="font-medium">Langkah yang diambil</h3>
            <ol className="-mx-3 mt-2">
              {result.tool_calls.map(tc => {
                const open = openStep === tc.step;
                return (
                  <li key={tc.step}>
                    <button type="button" aria-expanded={open} onClick={() => setOpenStep(open ? null : tc.step)} className="flex min-h-10 w-full items-start gap-3 rounded-[10px] px-3 py-2.5 text-start transition-colors hover:bg-raised">
                      <span className="w-4 flex-none text-end text-ink-3">{tc.step}</span>
                      <span className="min-w-0 flex-1 break-words">{describeStep(tc)}</span>
                      <ChevronDown className={cn("mt-0.5 h-4 w-4 flex-none text-ink-3 transition-transform duration-150", open && "rotate-180")} />
                    </button>
                    {open && <div className="mb-3 ms-10 me-3"><p className="mb-2 font-mono text-[12px] text-ink-3">{tc.tool_name}</p><JsonView data={{ input: tc.input, output: tc.output }} /></div>}
                  </li>
                );
              })}
            </ol>
          </div>
        )}
      </Panel>
    </div>
  );
}
