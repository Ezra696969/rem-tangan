"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { Check, CheckCircle2, CircleAlert, FileText, Landmark, QrCode, Search, TriangleAlert, XCircle } from "lucide-react";
import type { AgentEvaluateResponse, AgentTarget, CaseTarget, DestinationType, SyntheticSource, ToolCall } from "@/lib/types";
import { api, ApiError } from "@/lib/api";
import { depositPages, destinationLabel, destinationName, holdLabel, isHolding } from "@/lib/format";
import { cn } from "@/lib/utils";
import { Button, EmptyState, IconTile, Note, Panel, PanelHeader, Segmented } from "./ui";

const GROUPS: DestinationType[] = ["QRIS_MERCHANT", "BANK_ACCOUNT"];

function formatDuration(ms: number): string {
  if (!Number.isFinite(ms) || ms < 0) return "—";
  if (ms < 1000) return `${Math.round(ms)} md`;
  return `${(ms / 1000).toLocaleString("id-ID", { maximumFractionDigits: 1 })} dtk`;
}

function stepMeta(tc: ToolCall): { status: "ok" | "warn" | "error"; statusLabel: string; detail?: string } {
  const { tool_name, input, output } = tc;
  if (output.error) {
    return { status: "error", statusLabel: "Gagal", detail: String(output.error) };
  }
  if ((tool_name === "propose_destination" || tool_name === "finish_without_proposal") && output.accepted === false) {
    return {
      status: "warn",
      statusLabel: "Ditolak aturan",
      detail: output.reason ? String(output.reason) : input.reason ? String(input.reason) : undefined,
    };
  }
  const sourceRef = typeof output.doc_id === "string"
    ? output.doc_id
    : typeof input.doc_id === "string"
      ? input.doc_id
      : undefined;
  const reason = tool_name === "finish_without_proposal" && input.reason ? String(input.reason) : undefined;
  const extra = [
    sourceRef ? `Sumber: ${sourceRef}` : undefined,
    typeof output.source_name === "string" ? output.source_name : undefined,
    typeof output.verdict === "string" ? `Hasil: ${output.verdict}` : undefined,
    reason,
  ].filter(Boolean).join(" · ");
  return { status: "ok", statusLabel: "Berhasil", detail: extra || undefined };
}

const FLOW_STAGES = ["Bukti tersedia", "Pemrosesan agen", "Eskalasi", "Validasi manusia", "Dampak engine"] as const;

function currentStageIndex(r: AgentEvaluateResponse): number {
  const proposal = r.proposals[0];
  if (!proposal) return 1;
  if (proposal.outcome === "ALREADY_DECIDED") return 4;
  if (r.review_item) return 2;
  return 1;
}

/** Ubah tiap langkah agen menjadi kalimat singkat yang mudah dibaca. */
function describeStep({ tool_name, input, output }: ToolCall): string {
  if (output.error) return `Langkah gagal: ${String(output.error)}`;
  switch (tool_name) {
    case "search_pages": return `Mencari “${String(input.query)}” di halaman contoh — ditemukan ${String(output.count)} hasil`;
    case "read_page": return `Membaca halaman “${String(output.title)}”`;
    case "check_past_decisions": return `Mengecek keputusan lama — ${output.found ? "sudah ada catatan" : "belum ada keputusan"}`;
    case "propose_destination": return output.accepted ? "Mengirim usulan terstruktur ke antrean peninjau" : "Usulan ditahan karena belum lolos pengecekan sistem";
    case "finish_without_proposal": return output.accepted ? "Selesai tanpa mengajukan eskalasi" : "Belum boleh menyimpulkan tanpa bukti cukup";
    default: return tool_name;
  }
}

/** Satu kesimpulan utama, satu kalimat penjelas, dan satu tombol lanjutan. */
function describeResult(r: AgentEvaluateResponse, label: string): { head: string; support: string; button?: string; open?: CaseTarget; escalationReason?: string } {
  const proposal = r.proposals[0];
  const held = isHolding(r.evidence_record);
  if (!proposal) {
    const reason = r.tool_calls.findLast(t => t.tool_name === "finish_without_proposal" && t.output.accepted)?.input.reason;
    return {
      head: `Tidak ada bukti risiko yang ditemukan untuk ${label}`,
      support: `${reason ? `${String(reason)} ` : ""}${held ? "Transfer tetap ditahan berdasarkan keputusan lama." : "Ini bukan jaminan bahwa tujuan tersebut aman."}`,
      escalationReason: "Tidak dieskalasi — belum ditemukan bukti relevan yang memenuhi kriteria.",
    };
  }
  const targetName = destinationName(proposal.destination, [], proposal);
  if (proposal.outcome === "ALREADY_DECIDED") {
    return {
      head: `${targetName} sudah pernah diputuskan`,
      support: `Tidak ada bukti baru.${r.evidence_record ? ` Status saat ini: ${holdLabel(r.evidence_record).toLowerCase()}.` : ""}`,
      button: "Lihat keputusan",
      open: { account: proposal.destination },
      escalationReason: "Tidak dieskalasi ulang karena sudah ada keputusan peninjau sebelumnya.",
    };
  }
  const state = held ? "Transfer masih ditahan." : "Transfer belum ditahan otomatis — menunggu validasi manusia.";
  const open = r.review_item ? { reviewId: r.review_item.id, account: proposal.destination } : { account: proposal.destination };
  return proposal.verdict === "LIKELY_DEPOSIT"
    ? {
      head: `Indikasi deposit judi pada ${targetName}`,
      support: `Tercantum di ${depositPages(proposal)} halaman deposit. ${state}`,
      button: "Lihat bukti",
      open,
      escalationReason: proposal.downgrade_reason ?? `Dieskalasi ke peninjau karena terdeteksi di ${depositPages(proposal)} halaman contoh (AI tidak menahan uang sendiri).`,
    }
    : {
      head: `Bukti untuk ${targetName} belum cukup pasti`,
      support: `Ada petunjuk, tetapi belum memenuhi kriteria bukti kuat. ${state}`,
      button: "Lihat bukti",
      open,
      escalationReason: proposal.downgrade_reason ?? "Dieskalasi ke peninjau karena bukti belum lengkap atau saling bertentangan.",
    };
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
      <Panel>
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
                                      "flex w-full items-center gap-3 rounded-xl border px-3 py-2.5 text-start transition-[border-color,background-color] duration-150 disabled:opacity-60",
                                      active ? "border-ink bg-surface" : "border-line bg-surface-tint hover:border-ink/50 hover:bg-surface",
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
                              "flex w-full items-start gap-3 rounded-xl border px-3 py-2.5 text-start transition-[border-color,background-color] duration-150 disabled:opacity-60",
                              active ? "border-ink bg-surface" : "border-line bg-surface-tint hover:border-ink/50 hover:bg-surface",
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
            <h2 className="text-[20px] font-bold leading-7 text-bad">Penyelidikan gagal</h2>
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
            <h2 className="text-[22px] font-bold leading-7 tracking-[-0.02em] text-ink">{summary.head}</h2>
            <p className="mt-2 max-w-[65ch] break-words text-[14.5px] leading-6 text-ink-2">{summary.support}</p>

            {/* Ringkasan posisi dalam alur 5 tahap agen → peninjau → engine */}
            <ol aria-label="Tahap pemrosesan" className="mt-4 flex flex-wrap items-center gap-1.5">
              {FLOW_STAGES.map((stage, i) => {
                const activeIdx = currentStageIndex(result);
                const passed = i < activeIdx;
                const current = i === activeIdx;
                return (
                  <li key={stage} className="inline-flex items-center gap-1.5">
                    <span className={cn(
                      "inline-flex items-center gap-1.5 rounded-md border px-2 py-0.5 text-[12px] font-semibold",
                      current ? "border-accent bg-accent-soft text-accent" : passed ? "border-ok-line bg-ok-soft text-ok" : "border-line bg-surface-tint text-ink-3",
                    )}>
                      <span className="font-mono text-[11px]">{i + 1}</span>
                      {stage}
                    </span>
                  </li>
                );
              })}
            </ol>

            {summary.escalationReason && (
              <div className="mt-4 rounded-xl border border-line bg-surface-tint px-4 py-3 text-[13px] leading-5 text-ink-2">
                <span className="font-semibold text-ink">Alasan eskalasi: </span>
                {summary.escalationReason}
              </div>
            )}

            {result.proposals[0] && (
              <div className="mt-3 rounded-xl border border-line bg-surface px-4 py-3 text-[13.5px] leading-6 text-ink">
                <p className="mb-1 text-[12px] font-semibold text-ink-3">Ringkasan temuan</p>
                {result.proposals[0].reasoning}
              </div>
            )}

            {summary.open && (
              <Button variant="primary" size="lg" onClick={() => onOpenCase(summary.open!)} className="mt-5">
                {summary.button}
              </Button>
            )}

            {/* Activity timeline terbuka agar proses tool calling langsung terlihat tanpa klik tersembunyi */}
            <div className="mt-6 border-t border-line-subtle pt-5">
              <div className="mb-3.5 flex flex-wrap items-baseline justify-between gap-2">
                <h3 className="text-[14.5px] font-bold text-ink">
                  {result.fallback_reason ? "Timeline pencarian (tanpa AI)" : "Timeline tool calling agen"} ({result.tool_calls.length} langkah)
                </h3>
                <p className="text-[12px] text-ink-3">
                  Model: <span className="font-mono">{result.model_name}</span> · {formatDuration(result.duration_ms)}
                </p>
              </div>
              {result.tool_calls.length === 0 ? (
                <p className="text-[13px] text-ink-2">Tidak ada pemanggilan tool yang tercatat.</p>
              ) : (
                <ol className="relative space-y-3 border-s border-line ps-5">
                  {result.tool_calls.map(tc => {
                    const meta = stepMeta(tc);
                    const StatusIcon = meta.status === "error" ? XCircle : meta.status === "warn" ? CircleAlert : CheckCircle2;
                    return (
                      <li key={tc.step} className="relative">
                        <span
                          aria-hidden="true"
                          className={cn(
                            "absolute -start-[29px] top-0.5 grid h-4 w-4 place-items-center rounded-full bg-surface",
                            meta.status === "error" ? "text-bad" : meta.status === "warn" ? "text-accent" : "text-ok",
                          )}
                        >
                          <StatusIcon className="h-4 w-4" />
                        </span>
                        <div className="rounded-xl border border-line bg-surface-tint px-3.5 py-2.5">
                          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                            <span className="font-mono text-[12px] font-semibold text-ink">{tc.tool_name}</span>
                            <span className={cn(
                              "inline-flex items-center rounded border px-1.5 py-0.5 text-[11px] font-semibold leading-none",
                              meta.status === "error"
                                ? "border-bad-line bg-bad-soft text-bad"
                                : meta.status === "warn"
                                  ? "border-accent-line bg-accent-soft text-accent"
                                  : "border-ok-line bg-ok-soft text-ok",
                            )}>
                              {meta.statusLabel}
                            </span>
                            <span className="ms-auto font-mono text-[11.5px] text-ink-3">{formatDuration(tc.duration_ms)}</span>
                          </div>
                          <p className="mt-1 break-words text-[13px] leading-5 text-ink">{describeStep(tc)}</p>
                          {meta.detail && (
                            <p className="mt-1 break-words text-[12px] leading-4 text-ink-2">{meta.detail}</p>
                          )}
                        </div>
                      </li>
                    );
                  })}
                </ol>
              )}
            </div>
          </Panel>
        )}
      </div>
    </div>
  );
}
