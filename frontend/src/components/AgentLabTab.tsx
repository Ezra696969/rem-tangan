"use client";
import { useCallback, useEffect, useState } from "react";
import { Check, ChevronDown, FileText, LoaderCircle, QrCode, Search, Landmark, TriangleAlert } from "lucide-react";
import type { AgentEvaluateResponse, AgentTarget, DestinationType, Role, SyntheticSource, ToolCall } from "@/lib/types";
import { api, ApiError } from "@/lib/api";
import { destinationLabel, verdictLabel, verdictTone } from "@/lib/format";
import { cn } from "@/lib/utils";
import ProposalView from "./ProposalView";
import { Button, EmptyState, IconTile, JsonView, Note, Panel, PanelHeader, Segmented, Status } from "./ui";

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

  const sentToReview = result?.proposals.some(p => p.outcome === "SENT_TO_REVIEW");

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-6 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
      <Panel>
        <PanelHeader title="Mulai dari mana?" sub="Semua halaman, nama, dan nomor di sini fiktif" />
        <Segmented<Mode> label="Titik awal penyelidikan" value={mode} onChange={setMode} className="flex"
          options={[{ value: "target", label: "Rekening atau QRIS" }, { value: "page", label: "Halaman web" }]} />

        <div role="group" tabIndex={0} aria-label={mode === "target" ? "Daftar tujuan" : "Daftar halaman"} className="mt-4 max-h-[420px] space-y-1.5 overflow-y-auto overscroll-contain pe-1">
          {loadError ? (
            <EmptyState title="Halaman contoh belum bisa dimuat" action={<Button size="sm" onClick={load}>Muat lagi</Button>}>Cek sambungan ke server.</EmptyState>
          ) : mode === "target" ? GROUPS.map(type => (
            <div key={type} className="mb-3 last:mb-0">
              <p className="mb-1.5 px-1 text-[12.5px] font-medium text-ink-2">{destinationLabel[type]}</p>
              <div className="space-y-1.5">
                {targets.filter(t => t.destination_type === type).map(t => {
                  const active = target === t.destination;
                  return (
                    <button key={t.destination} type="button" aria-pressed={active} onClick={() => setTarget(t.destination)}
                      className={cn(
                        "flex w-full items-center gap-3 rounded-xl border px-3 py-2.5 text-start transition-[border-color,background-color,box-shadow] duration-150",
                        active ? "border-accent bg-accent-soft shadow-ctrl" : "border-line bg-surface-tint hover:border-accent-line hover:bg-surface",
                      )}>
                      <IconTile tone={type === "QRIS_MERCHANT" ? "info" : "neutral"} className="h-8 w-8 rounded-lg">
                        {type === "QRIS_MERCHANT" ? <QrCode className="h-4 w-4" /> : <Landmark className="h-4 w-4" />}
                      </IconTile>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate font-semibold text-ink">{t.name}</span>
                        <span className="block font-mono text-[12px] text-ink-3">{t.destination}</span>
                      </span>
                      <span className={cn("grid h-5 w-5 flex-none place-items-center rounded-full border transition-colors", active ? "border-accent bg-accent text-on-accent" : "border-control/40 bg-surface")}>
                        {active && <Check className="h-3 w-3 stroke-[2.5]" />}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          )) : sources.map(s => {
            const active = page === s.doc_id;
            return (
              <button key={s.doc_id} type="button" aria-pressed={active} onClick={() => setPage(s.doc_id)}
                className={cn(
                  "block w-full rounded-xl border px-3 py-2.5 text-start transition-[border-color,background-color,box-shadow] duration-150",
                  active ? "border-accent bg-accent-soft shadow-ctrl" : "border-line bg-surface-tint hover:border-accent-line hover:bg-surface",
                )}>
                <span className="flex items-center justify-between gap-2">
                  <span className="flex min-w-0 items-center gap-2 font-semibold text-ink"><FileText className="h-4 w-4 flex-none text-accent" /><span className="truncate">{s.title}</span></span>
                  <span className="flex-none font-mono text-[12px] text-ink-3">{s.doc_id}</span>
                </span>
                <span className={cn("mt-1 block whitespace-pre-wrap break-words text-[12.5px] text-ink-2", !active && "line-clamp-2")}>{s.raw_text}</span>
              </button>
            );
          })}
        </div>

        <Button variant="primary" size="lg" disabled={!!running || targets.length === 0} onClick={run} className="mt-5 w-full">
          {running ? <><LoaderCircle className="h-4 w-4 animate-spin" />Menyelidiki {running}…</> : <><Search className="h-4 w-4" />Selidiki {subject}</>}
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
            <Note tone="info" icon={<LoaderCircle className="h-[18px] w-[18px] animate-spin" />}>
              <p className="font-semibold text-ink">AI sedang menyelidiki {running}</p>
              <p className="mt-0.5 text-ink-2">Biasanya belasan detik, bisa sampai dua menit kalau antrean Gemini penuh. Kamu boleh membuka layar lain sambil menunggu.</p>
            </Note>
          )}
          {!result && !running && (
            <EmptyState title="Belum ada penyelidikan">Pilih titik awal, lalu tekan Selidiki. AI akan membaca halaman contoh, mencocokkan nomornya, dan mengirim usulan ke peninjau.</EmptyState>
          )}
          {result && (
            <div>
              {result.fallback_reason && (
                <Note tone="bad" icon={<TriangleAlert className="h-[18px] w-[18px]" />} className="mb-5">
                  <p className="font-semibold">AI tidak dipakai kali ini</p>
                  <p className="mt-0.5">{result.fallback_reason} Hasil di bawah memakai aturan kata kunci sederhana, jadi lebih mudah keliru.</p>
                </Note>
              )}
              <div className="py-1">
                <p className="max-w-[70ch] break-words text-[14.5px] leading-[22px] text-ink">{result.summary}</p>
              </div>
              {result.proposals.map(p => <div key={p.destination} className="mt-6 border-t border-line pt-6"><ProposalView proposal={p} /></div>)}
              {sentToReview && <Button variant="soft" onClick={onOpenReviews} className="mt-4">Buka antrean peninjauan</Button>}
            </div>
          )}
        </div>

        {result && (
          <div className="mt-6 border-t border-line pt-6">
            <h3 className="font-semibold text-ink">Langkah yang diambil</h3>
            <ol className="mt-2 divide-y divide-line-subtle">
              {result.tool_calls.map(tc => {
                const open = openStep === tc.step;
                return (
                  <li key={tc.step}>
                    <button type="button" aria-expanded={open} onClick={() => setOpenStep(open ? null : tc.step)} className="flex min-h-11 w-full items-center gap-3 rounded-xl px-2 py-2.5 text-start transition-colors hover:bg-surface-tint">
                      <span className="grid h-6 w-6 flex-none place-items-center rounded-full bg-accent-soft text-[11.5px] font-bold text-accent">{tc.step}</span>
                      <span className="min-w-0 flex-1 break-words text-[13.5px] font-medium text-ink">{describeStep(tc)}</span>
                      <ChevronDown className={cn("h-4 w-4 flex-none text-ink-3 transition-transform duration-150", open && "rotate-180")} />
                    </button>
                    {open && <div className="px-2 pb-3 pt-1 ps-11"><p className="mb-1.5 font-mono text-[11.5px] text-ink-3">{tc.tool_name}</p><JsonView data={{ input: tc.input, output: tc.output }} /></div>}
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
