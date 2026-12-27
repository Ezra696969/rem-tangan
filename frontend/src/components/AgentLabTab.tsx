"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { TriangleAlert } from "lucide-react";
import type { AgentEvaluateResponse, AgentTarget, CaseTarget, DestinationType, Role, ToolCall } from "@/lib/types";
import { api, ApiError } from "@/lib/api";
import { depositPages, destinationLabel, destinationName, holdLabel, isHolding } from "@/lib/format";
import { cn } from "@/lib/utils";
import { Button, EmptyState, Note, Panel, inputCls } from "./ui";

const GROUPS: DestinationType[] = ["QRIS_MERCHANT", "BANK_ACCOUNT"];

/** Langkah agen dalam kalimat biasa, dari data asli yang dikirim server. */
function describeStep({ tool_name, input, output }: ToolCall): string {
  if (output.error) return `Langkah gagal: ${String(output.error)}`;
  switch (tool_name) {
    case "search_pages": return `Mencari “${String(input.query)}” di halaman contoh, ketemu ${String(output.count)}`;
    case "read_page": return `Membaca halaman ${String(output.title)}`;
    case "check_past_decisions": return `Mengecek catatan lama, ${output.found ? "sudah ada" : "belum ada"}`;
    case "propose_destination": return output.accepted ? "Menyusun usulan" : "Usulannya belum lolos pengecekan sistem";
    case "finish_without_proposal": return output.accepted ? "Selesai tanpa usulan" : "Belum boleh menyimpulkan";
    default: return tool_name;
  }
}

/** Satu kesimpulan, satu kalimat pendukung, dan satu tujuan tombol. */
function describeResult(r: AgentEvaluateResponse, name: string): { head: string; support: string; button?: string; open?: CaseTarget } {
  const proposal = r.proposals[0];
  const held = isHolding(r.evidence_record);
  if (!proposal) {
    const reason = r.tool_calls.findLast(t => t.tool_name === "finish_without_proposal" && t.output.accepted)?.input.reason;
    return { head: `Belum ada bukti soal ${name}`, support: `${reason ? `${String(reason)} ` : ""}${held ? "Transfer masih ditahan karena keputusan lama." : "Ini bukan jaminan aman."}` };
  }
  if (proposal.outcome === "ALREADY_DECIDED") {
    return {
      head: `${name} sudah pernah diputuskan`,
      support: `Tidak ada bukti baru.${r.evidence_record ? ` Keputusannya tetap: ${holdLabel(r.evidence_record).toLowerCase().replace(/ sampai .*/, "")}.` : ""}`,
      button: "Lihat keputusan", open: { account: proposal.destination },
    };
  }
  const state = held ? "Transfer masih ditahan." : "Transfer belum ditahan.";
  const open = r.review_item ? { reviewId: r.review_item.id, account: proposal.destination } : { account: proposal.destination };
  return proposal.verdict === "LIKELY_DEPOSIT"
    ? { head: `${name} diduga tempat deposit judi`, support: `Muncul di ${depositPages(proposal)} halaman deposit. ${state}`, button: "Lihat bukti", open }
    : { head: `${name} belum jelas`, support: `Ada petunjuk, tapi belum cukup. ${state}`, button: "Lihat bukti", open };
}

export default function AgentLabTab({ role, visible, notify, onDone, onOpenCase }: {
  role: Role; visible: boolean; notify: (m: string, ok?: boolean) => void; onDone: () => void; onOpenCase: (t: CaseTarget) => void;
}) {
  const [targets, setTargets] = useState<AgentTarget[]>([]);
  const [loadError, setLoadError] = useState(false);
  const [target, setTarget] = useState("ID-SIM-2001");
  const [running, setRunning] = useState(false);
  const [result, setResult] = useState<AgentEvaluateResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const away = useRef(false);
  away.current = !visible;

  const load = useCallback(async () => {
    try { setTargets((await api.getSyntheticSources(role)).targets); setLoadError(false); }
    catch { setLoadError(true); }
  }, [role]);
  useEffect(() => { load(); }, [load]);

  const name = destinationName(target, targets);

  async function run() {
    setRunning(true); setResult(null); setError(null);
    try {
      setResult(await api.evaluateAgent({ account_number: target }, role));
      if (away.current) notify(`Penyelidikan ${name} selesai.`);
      onDone();
    } catch (e) {
      const message = e instanceof ApiError ? e.message : "Coba lagi sebentar lagi.";
      setError(message);
      if (away.current) notify(`Penyelidikan ${name} gagal. ${message}`, false);
    } finally { setRunning(false); }
  }

  const summary = result && describeResult(result, name);
  const card = "rounded-[18px] sm:p-[26px]";

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-5 text-[15px] leading-[1.5]">
      <Panel className={card}>
        {loadError ? (
          <EmptyState title="Daftar tujuan belum bisa dimuat" action={<Button size="sm" onClick={load}>Muat lagi</Button>}>Cek sambungan ke server.</EmptyState>
        ) : (
          <form onSubmit={e => { e.preventDefault(); run(); }}>
            <label htmlFor="tujuan-uang" className="mb-2 block font-semibold text-ink">Rekening atau merchant</label>
            <div className="flex flex-col gap-3 md:flex-row">
              <select id="tujuan-uang" disabled={running || targets.length === 0} value={target} onChange={e => { setTarget(e.target.value); setResult(null); setError(null); }}
                className={cn(inputCls, "min-h-12 min-w-0 flex-1 sm:text-[15px]")}>
                {GROUPS.map(type => (
                  <optgroup key={type} label={destinationLabel[type]}>
                    {targets.filter(t => t.destination_type === type).map(t => <option key={t.destination} value={t.destination}>{t.name} ({t.destination})</option>)}
                  </optgroup>
                ))}
              </select>
              <Button type="submit" variant="primary" size="lg" disabled={running || targets.length === 0}>{running ? "Menyelidiki…" : "Selidiki"}</Button>
            </div>
          </form>
        )}
      </Panel>

      <div aria-live="polite" className="empty:hidden">
        {running && (
          <Panel className={card}>
            <p className="font-semibold text-ink">AI sedang menyelidiki {name}…</p>
            <p className="mt-1 text-ink-2">Bisa sampai dua menit. Kamu boleh membuka layar lain.</p>
          </Panel>
        )}
        {error && (
          <Panel className={card}>
            <h2 className="text-[21px] font-bold leading-[1.35] tracking-[-0.01em] text-bad">Penyelidikan gagal</h2>
            <p className="mt-1.5 break-words text-ink-2">{error}</p>
            <Button variant="primary" size="lg" onClick={run} className="mt-[22px]">Coba lagi</Button>
          </Panel>
        )}
        {result && summary && (
          <Panel className={card}>
            {result.fallback_reason && (
              <Note tone="bad" icon={<TriangleAlert className="h-[18px] w-[18px]" />} className="mb-5">
                <p className="font-semibold">AI tidak dipakai kali ini</p>
                <p className="mt-0.5">{result.fallback_reason} Hasil ini dari pencarian kata kunci, jadi lebih mudah keliru.</p>
              </Note>
            )}
            <h2 className="max-w-[32ch] break-words text-[21px] font-bold leading-[1.35] tracking-[-0.01em] text-ink">{summary.head}</h2>
            <p className="mt-1.5 max-w-[70ch] break-words text-ink-2">{summary.support}</p>
            {summary.open && <Button variant="primary" size="lg" onClick={() => onOpenCase(summary.open!)} className="mt-[22px]">{summary.button}</Button>}
            <details className="mt-5 border-t border-line-subtle pt-1.5">
              <summary className="cursor-pointer py-2.5 font-semibold text-ink-2 hover:text-accent">{result.fallback_reason ? "Langkah tanpa AI" : "Langkah AI"} ({result.tool_calls.length})</summary>
              <ol className="mb-2 list-decimal ps-[22px]">
                {result.tool_calls.map(tc => <li key={tc.step} className="break-words py-[3px]">{describeStep(tc)}</li>)}
              </ol>
              <p className="text-[13px] text-ink-2">{result.model_name}, {(result.duration_ms / 1000).toLocaleString("id-ID", { maximumFractionDigits: 1 })} detik</p>
            </details>
          </Panel>
        )}
      </div>
    </div>
  );
}
