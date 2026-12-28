"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { Check, FileText, Landmark, QrCode, Search, TriangleAlert } from "lucide-react";
import type { AgentEvaluateResponse, AgentTarget, CaseTarget, DestinationType, SyntheticSource, ToolCall } from "@/lib/types";
import { api, ApiError } from "@/lib/api";
import { depositPages, destinationLabel, destinationName, holdLabel, isHolding } from "@/lib/format";
import { cn } from "@/lib/utils";
import { Button, EmptyState, IconTile, Note, Panel, PanelHeader, Segmented } from "./ui";

const GROUPS: DestinationType[] = ["QRIS_MERCHANT", "BANK_ACCOUNT"];

/** Ubah tiap langkah agen menjadi kalimat singkat yang mudah dibaca. */
function describeStep({ tool_name, input, output }: ToolCall): string {
  if (output.error) return `Langkah gagal: ${String(output.error)}`;
  switch (tool_name) {
    case "search_pages": return `Mencari “${String(input.query)}” di halaman contoh — ketemu ${String(output.count)}`;
    case "read_page": return `Membaca halaman “${String(output.title)}”`;
    case "check_past_decisions": return `Mengecek keputusan lama — ${output.found ? "sudah ada" : "belum ada"}`;
    case "propose_destination": return output.accepted ? "Menyusun usulan untuk peninjau" : "Usulannya belum lolos pengecekan sistem";
    case "finish_without_proposal": return output.accepted ? "Selesai tanpa usulan" : "Belum boleh menyimpulkan";
    default: return tool_name;
  }
}

/** Satu kesimpulan utama, satu kalimat penjelas, dan satu tombol lanjutan. */
function describeResult(r: AgentEvaluateResponse, label: string): { head: string; support: string; button?: string; open?: CaseTarget } {
  const proposal = r.proposals[0];
  const held = isHolding(r.evidence_record);
  if (!proposal) {
    const reason = r.tool_calls.findLast(t => t.tool_name === "finish_without_proposal" && t.output.accepted)?.input.reason;
    return {
      head: `Belum ada bukti soal ${label}`,
      support: `${reason ? `${String(reason)} ` : ""}${held ? "Transfer masih ditahan berdasarkan keputusan lama." : "Meski begitu, ini bukan jaminan aman."}`,
    };
  }
  const targetName = destinationName(proposal.destination, [], proposal);
  if (proposal.outcome === "ALREADY_DECIDED") {
    return {
      head: `${targetName} sudah pernah diputuskan`,
      support: `Tidak ada bukti baru.${r.evidence_record ? ` Status saat ini: ${holdLabel(r.evidence_record).toLowerCase()}.` : ""}`,
      button: "Lihat keputusan",
      open: { account: proposal.destination },
    };
  }
  const state = held ? "Transfer masih ditahan." : "Transfer belum ditahan.";
  const open = r.review_item ? { reviewId: r.review_item.id, account: proposal.destination } : { account: proposal.destination };
  return proposal.verdict === "LIKELY_DEPOSIT"
    ? { head: `${targetName} diduga tempat deposit judi`, support: `Muncul di ${depositPages(proposal)} halaman deposit. ${state}`, button: "Lihat bukti", open }
    : { head: `${targetName} belum jelas`, support: `Ada petunjuk, tapi belum cukup kuat. ${state}`, button: "Lihat bukti", open };
}

export default function AgentLabTab({ visible, notify, onDone, onOpenCase }: {
  visible: boolean; notify: (m: string, ok?: boolean) => void; onDone: () => void; onOpenCase: (t: CaseTarget) => void;
}) {
  const [sourceMode, setSourceMode] = useState<"destination" | "page">("destination");
  const [targets, setTargets] = useState<AgentTarget[]>([]);
  const [sources, setSources] = useState<SyntheticSource[]>([]);
  const [loadError, setLoadError] = useState(false);
  const [pickedTarget, setPickedTarget] = useState("ID-SIM-2001");
  const [pickedDoc, setPickedDoc] = useState("");
  const [running, setRunning] = useState(false);
  const [result, setResult] = useState<AgentEvaluateResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const away = useRef(false);
  away.current = !visible;

  const load = useCallback(async () => {
    try {
      const data = await api.getSyntheticSources();
      setTargets(data.targets);
      setSources(data.sources);
      setPickedDoc(prev => prev || data.sources[0]?.doc_id || "");
      setLoadError(false);
    } catch {
      setLoadError(true);
    }
  }, []);
  useEffect(() => { load(); }, [load]);

  const activeLabel = sourceMode === "destination"
    ? destinationName(pickedTarget, targets)
    : (sources.find(s => s.doc_id === pickedDoc)?.title ?? pickedDoc);
  const ready = sourceMode === "destination" ? targets.length > 0 && !!pickedTarget : sources.length > 0 && !!pickedDoc;

  async function run() {
    if (!ready) return;
    setRunning(true); setResult(null); setError(null);
    try {
      const body = sourceMode === "destination" ? { account_number: pickedTarget } : { doc_id: pickedDoc };
      setResult(await api.evaluateAgent(body));
      if (away.current) notify(`Penyelidikan ${activeLabel} selesai.`);
      onDone();
    } catch (e) {
      const message = e instanceof ApiError ? e.message : "Penyelidikan gagal dijalankan. Coba lagi sebentar.";
      setError(message);
      if (away.current) notify(`Penyelidikan ${activeLabel} gagal. ${message}`, false);
    } finally {
      setRunning(false);
    }
  }

  const summary = result && describeResult(result, activeLabel);

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-6 lg:grid-cols-[minmax(0,440px)_minmax(0,1fr)]">
      {/* Kolom kiri: pilih sumber penyelidikan */}
      <Panel className="border-[1.5px] border-line">
        <PanelHeader title="Mulai dari mana?" sub="Semua halaman, nama, dan nomor di sini fiktif" />

        {loadError ? (
          <EmptyState title="Daftar contoh belum bisa dimuat" action={<Button size="sm" variant="primary" onClick={load}>Muat ulang</Button>}>
            Periksa sambungan ke server backend.
          </EmptyState>
        ) : (
          <>
            <Segmented
              label="Pilih titik awal penyelidikan"
              value={sourceMode}
              onChange={m => { setSourceMode(m); setResult(null); setError(null); }}
              className="mb-4 flex"
              options={[
                { value: "destination", label: "Rekening atau QRIS" },
                { value: "page", label: "Halaman web" },
              ]}
            />

            {/* Scroll area diberi fade bawah & ruang lega supaya item terakhir tidak terpotong kaku */}
            <div className="relative">
              <div className="max-h-[380px] overflow-y-auto overscroll-contain pe-1 pb-6">
                {sourceMode === "destination" ? (
                  <div className="space-y-4">
                    {GROUPS.map(type => {
                      const group = targets.filter(t => t.destination_type === type);
                      if (group.length === 0) return null;
                      return (
                        <div key={type}>
                          <p className="mb-2 text-[12px] font-semibold text-ink-2">{destinationLabel[type]}</p>
                          <ul className="grid gap-2">
                            {group.map(t => {
                              const active = pickedTarget === t.destination;
                              const Icon = type === "QRIS_MERCHANT" ? QrCode : Landmark;
                              return (
                                <li key={t.destination}>
                                  <button
                                    type="button"
                                    disabled={running}
                                    aria-pressed={active}
                                    onClick={() => { setPickedTarget(t.destination); setResult(null); setError(null); }}
                                    className={cn(
                                      "flex w-full items-center gap-3 rounded-lg border-[1.5px] px-3 py-2.5 text-start transition-[border-color,background-color] duration-150 disabled:opacity-60",
                                      active ? "border-ink bg-surface" : "border-line bg-surface-tint hover:border-ink hover:bg-surface",
                                    )}
                                  >
                                    <IconTile tone={type === "QRIS_MERCHANT" ? "info" : "neutral"} className="h-8 w-8 rounded-md">
                                      <Icon className="h-4 w-4" />
                                    </IconTile>
                                    <span className="min-w-0 flex-1">
                                      <span className="block truncate text-[14px] font-semibold text-ink">{t.name}</span>
                                      <span className="block font-mono text-[12px] text-ink-3">{t.destination}</span>
                                    </span>
                                    <span className={cn("grid h-5 w-5 flex-none place-items-center rounded-full border transition-colors", active ? "border-accent bg-accent text-on-accent" : "border-control/50 bg-surface")}>
                                      {active && <Check className="h-3 w-3 stroke-[2.5]" />}
                                    </span>
                                  </button>
                                </li>
                              );
                            })}
                          </ul>
                        </div>
                      );
                    })}
                  </div>
                ) : (
                  <ul className="grid gap-2">
                    {sources.map(s => {
                      const active = pickedDoc === s.doc_id;
                      return (
                        <li key={s.doc_id}>
                          <button
                            type="button"
                            disabled={running}
                            aria-pressed={active}
                            onClick={() => { setPickedDoc(s.doc_id); setResult(null); setError(null); }}
                            className={cn(
                              "flex w-full items-start gap-3 rounded-lg border-[1.5px] px-3 py-2.5 text-start transition-[border-color,background-color] duration-150 disabled:opacity-60",
                              active ? "border-ink bg-surface" : "border-line bg-surface-tint hover:border-ink hover:bg-surface",
                            )}
                          >
                            <IconTile tone="neutral" className="mt-0.5 h-8 w-8 rounded-md">
                              <FileText className="h-4 w-4" />
                            </IconTile>
                            <span className="min-w-0 flex-1">
                              <span className="block text-[13.5px] font-semibold leading-5 text-ink">{s.title}</span>
                              <span className="mt-0.5 block text-[12px] text-ink-3">
                                {s.source_name} · <span className="font-mono">{s.doc_id}</span>
                              </span>
                            </span>
                            <span className={cn("mt-1 grid h-5 w-5 flex-none place-items-center rounded-full border transition-colors", active ? "border-accent bg-accent text-on-accent" : "border-control/50 bg-surface")}>
                              {active && <Check className="h-3 w-3 stroke-[2.5]" />}
                            </span>
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </div>
              <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 bottom-0 h-8 bg-gradient-to-t from-surface to-transparent" />
            </div>

            <div className="mt-3 border-t border-line-subtle pt-4">
              <Button variant="primary" size="lg" disabled={running || !ready} onClick={run} className="w-full">
                <Search className="h-4 w-4" />
                {running ? "Sedang menyelidiki…" : sourceMode === "destination" ? `Selidiki ${pickedTarget}` : `Baca ${pickedDoc}`}
              </Button>
            </div>
          </>
        )}
      </Panel>

      {/* Kolom kanan: hasil penyelidikan */}
      <div aria-live="polite">
        {!running && !error && !result && (
          <Panel>
            <PanelHeader title="Hasil penyelidikan" />
            <EmptyState title="Belum ada hasil">
              Pilih rekening, merchant QRIS, atau halaman web di sebelah kiri, lalu tekan tombol Selidiki. AI akan membaca halaman contoh, mencocokkan nomornya, dan mengirim usulan ke menu Perlu diputuskan.
            </EmptyState>
          </Panel>
        )}

        {running && (
          <Panel>
            <PanelHeader title="Sedang menyelidiki…" />
            <p className="text-[14px] font-semibold text-ink">AI sedang memeriksa {activeLabel}.</p>
            <p className="mt-1 text-[13.5px] text-ink-2">Prosesnya bisa memakan waktu sampai dua menit. Kamu tetap boleh membuka menu lain sambil menunggu.</p>
          </Panel>
        )}

        {error && (
          <Panel className="border-bad-line">
            <h2 className="font-display text-[22px] leading-7 text-bad">Penyelidikan gagal</h2>
            <p className="mt-1.5 break-words text-[14px] text-ink-2">{error}</p>
            <Button variant="primary" size="lg" onClick={run} className="mt-5">Coba lagi</Button>
          </Panel>
        )}

        {result && summary && (
          <Panel>
            {result.fallback_reason && (
              <Note tone="bad" icon={<TriangleAlert className="h-[18px] w-[18px]" />} className="mb-5">
                <p className="font-semibold">AI sedang tidak dipakai</p>
                <p className="mt-0.5">{result.fallback_reason} Hasil ini berasal dari pencarian kata kunci, jadi lebih mudah keliru.</p>
              </Note>
            )}
            <p className="eyebrow text-ink-3">Kesimpulan</p>
            <h2 className="font-display mt-1 text-[26px] leading-8 text-ink">{summary.head}</h2>
            <p className="mt-2 max-w-[65ch] break-words text-[14.5px] leading-6 text-ink-2">{summary.support}</p>

            {result.proposals[0] && (
              <div className="mt-4 rounded-lg border border-line bg-surface-tint px-4 py-3 text-[13.5px] leading-6 text-ink">
                {result.proposals[0].reasoning}
              </div>
            )}

            {summary.open && (
              <Button variant="primary" size="lg" onClick={() => onOpenCase(summary.open!)} className="mt-5">
                {summary.button}
              </Button>
            )}

            <details className="mt-6 border-t border-line-subtle pt-2">
              <summary className="cursor-pointer py-2 text-[14px] font-semibold text-ink-2 hover:text-ink">
                {result.fallback_reason ? "Langkah pencarian tanpa AI" : "Langkah AI"} ({result.tool_calls.length})
              </summary>
              <ol className="mb-2 mt-1 list-decimal space-y-1 ps-5 text-[13.5px] text-ink">
                {result.tool_calls.map(tc => <li key={tc.step} className="break-words">{describeStep(tc)}</li>)}
              </ol>
              <p className="text-[12.5px] text-ink-3">
                Model: {result.model_name} · {(result.duration_ms / 1000).toLocaleString("id-ID", { maximumFractionDigits: 1 })} detik
              </p>
            </details>
          </Panel>
        )}
      </div>
    </div>
  );
}
