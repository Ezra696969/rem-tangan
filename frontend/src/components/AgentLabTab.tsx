"use client";
import { useCallback, useEffect, useState } from "react";
import { Bot, Play, ChevronDown, ChevronRight, Wrench, CheckCircle2, ShieldCheck, CircleDashed, CircleAlert, Ban, Info } from "lucide-react";
import type { AgentEvaluateResponse, Role, SyntheticSource } from "@/lib/types";
import { api, ApiError } from "@/lib/api";
import { formatDateTime, evidenceLabel, evidenceTone, type Tone } from "@/lib/format";
import { Card, CardHeader, EmptyState, JsonView, NoteBox, StatusPill, btnPrimary, inputCls, labelCls } from "./ui";
import { cn } from "@/lib/utils";

const CARDS: { acct: string; title: string; desc: string; tone: Tone; pill: string; icon: React.ReactNode }[] = [
  { acct: "8801-0001", title: "NORMAL", desc: "Tanpa bukti terdaftar — transfer langsung selesai.", tone: "ok", pill: "Normal", icon: <CheckCircle2 className="h-5 w-5 text-[#0f9a5a]" /> },
  { acct: "8801-0002", title: "BELUM PASTI / Konflik", desc: "Dokumen incomplete/conflict → antrean review, tidak auto-hold.", tone: "warn", pill: "Belum pasti", icon: <CircleAlert className="h-5 w-5 text-[#b86e00]" /> },
  { acct: "8801-0003", title: "BUKTI KUAT", desc: "Bukti valid & belum kedaluwarsa → transfer HELD.", tone: "bad", pill: "Bukti kuat", icon: <ShieldCheck className="h-5 w-5 text-[#d23a2e]" /> },
  { acct: "8801-0004", title: "KEDALUWARSA", desc: "expires_at lampau → diabaikan engine, recheck queue.", tone: "neutral", pill: "Kedaluwarsa", icon: <Ban className="h-5 w-5 text-[#8790a2]" /> },
];
const CAT_TONE: Record<string, Tone> = { valid: "bad", incomplete: "warn", conflict: "warn", expired: "neutral", normal: "ok" };

export default function AgentLabTab({ role, notify, onDone }: { role: Role; notify: (m: string, ok?: boolean) => void; onDone?: () => void }) {
  const [sources, setSources] = useState<SyntheticSource[]>([]);
  const [selectedAcct, setSelectedAcct] = useState<string>("8801-0003");
  const [selectedDoc, setSelectedDoc] = useState<string>("");
  const [catFilter, setCatFilter] = useState("");
  const [running, setRunning] = useState(false);
  const [result, setResult] = useState<AgentEvaluateResponse | null>(null);
  const [openStep, setOpenStep] = useState<number | null>(1);

  const load = useCallback(async () => {
    try { const r = await api.getSyntheticSources(role); setSources(r.sources); }
    catch (e) { notify(e instanceof ApiError ? e.message : "Gagal memuat synthetic sources.", false); }
  }, [role, notify]);
  useEffect(() => { load(); }, [load]);

  async function run() {
    setRunning(true); setResult(null);
    try {
      // Prefer doc_id when a specific source is selected; otherwise account_number drives the 5-tool flow.
      const body = selectedDoc ? { account_number: selectedAcct || null, doc_id: selectedDoc } : { account_number: selectedAcct || null, doc_id: null };
      const res = await api.evaluateAgent(body, role);
      setResult(res); setOpenStep(1);
      notify(`Agent selesai: ${res.final_status} dalam ${res.duration_ms} ms (${res.run_mode}).`);
      onDone?.();
    } catch (e) { notify(e instanceof ApiError ? e.message : "Agent gagal berjalan.", false); }
    finally { setRunning(false); }
  }

  const shown = sources.filter(s => !catFilter || s.category === catFilter);

  return (
    <div className="space-y-5">
      {/* 4 scenario cards — clean white, dot pill, no side stripes */}
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {CARDS.map(c => {
          const selected = selectedAcct === c.acct && !selectedDoc;
          return (
            <button key={c.acct} onClick={() => { setSelectedAcct(c.acct); setSelectedDoc(""); }}
              className={cn(
                "rounded-[16px] border border-[#e6e9f0] bg-white p-5 text-left shadow-[0_1px_2px_rgba(16,24,40,0.04)] transition-all hover:-translate-y-0.5 hover:shadow-[0_12px_32px_rgba(16,24,40,0.12),0_0_0_1px_rgba(16,24,40,0.05)]",
                selected && "border-[#c6dcf5] bg-[#eaf2fc]/60 ring-1 ring-[#c6dcf5]",
              )}>
              <div className="flex items-center justify-between"><span className="font-mono text-[14px] font-extrabold text-[#101828]">{c.acct}</span>{c.icon}</div>
              <div className="mt-1.5 text-[15px] font-bold text-[#101828]">{c.title}</div>
              <p className="mt-1 text-[12.5px] leading-relaxed text-[#5b6476]">{c.desc}</p>
              <div className="mt-3"><StatusPill tone={c.tone}>{selected ? "Terpilih" : c.pill}</StatusPill></div>
            </button>
          );
        })}
      </div>

      {/* g-21: source picker (left) · trace (right) */}
      <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1.65fr)_minmax(0,1fr)]">
        <Card>
          <CardHeader
            title={<span className="flex items-center gap-2"><Bot className="h-5 w-5 text-[#0a66c2]" /> Synthetic Sources Selector</span>}
            sub={`${sources.length} dokumen terkurasi, 100% sintetis — pilih dokumen spesifik, atau kosongkan untuk alur berbasis nomor rekening.`}
          />
          <div className="grid gap-3 sm:grid-cols-[200px_1fr]">
            <div><label className={labelCls}>Filter kategori</label>
              <select className={inputCls} value={catFilter} onChange={e => setCatFilter(e.target.value)}>
                <option value="">Semua kategori</option>
                {["valid", "incomplete", "conflict", "expired", "normal"].map(c => <option key={c} value={c}>{c}</option>)}
              </select></div>
            <div><label className={labelCls}>Dokumen (doc_id)</label>
              <select className={inputCls} value={selectedDoc} onChange={e => { setSelectedDoc(e.target.value); const s = sources.find(x => x.doc_id === e.target.value); if (s) setSelectedAcct(s.target_account_hint); }}>
                <option value="">— Berbasis nomor rekening ({selectedAcct}) —</option>
                {shown.map(s => <option key={s.doc_id} value={s.doc_id}>{s.doc_id} · {s.target_account_hint} · {s.category} — {s.label}</option>)}
              </select></div>
          </div>

          {shown.length > 0 && (
            <div className="mt-4">
              {shown.slice(0, 18).map(s => {
                const selected = selectedDoc === s.doc_id;
                return (
                  <button key={s.doc_id} onClick={() => { setSelectedDoc(s.doc_id); setSelectedAcct(s.target_account_hint); }}
                    className={cn("flex w-full items-start gap-3 border-t border-[#e6e9f0] py-3 text-left first:border-t-0 first:pt-[2px] group rounded-[11px] px-2 -mx-2 hover:bg-[#f7f8fb]", selected && "bg-[#eaf2fc]/60")}>
                    <span className="min-w-0 flex-1">
                      <span className="flex flex-wrap items-center gap-1.5">
                        <span className="font-mono text-[12px] font-bold text-[#101828] group-hover:text-[#0a66c2]">{s.doc_id}</span>
                        <StatusPill tone={CAT_TONE[s.category] ?? "neutral"}>{s.category}</StatusPill>
                      </span>
                      <span className="mt-1 block text-[13px] font-semibold leading-snug text-[#101828]">{s.label}</span>
                      <span className="mt-0.5 block text-[11.5px] text-[#8790a2]">{s.source_name} · {formatDateTime(s.published_at)} · → {s.target_account_hint} ({s.bank_hint})</span>
                      <span className="mt-1 line-clamp-2 block text-[11.5px] leading-relaxed text-[#5b6476]">{s.raw_text}</span>
                      <span className="mt-1 block text-[10.5px] font-semibold text-[#0f9a5a]">{s.authorization_status}</span>
                    </span>
                  </button>
                );
              })}
            </div>
          )}

          <div className="mt-5">
            <button disabled={running} onClick={run} className={cn(btnPrimary, "h-[48px] w-full text-[15px] sm:w-auto sm:px-8")}>
              <Play className="h-5 w-5" /> {running ? "Agent berjalan…" : "Jalankan AI Evidence Agent"}
            </button>
            <NoteBox icon={<Info className="h-4 w-4" />} className="mt-4">
              POST /api/agent/evaluate — Gemini Function Calling bila kunci tersedia, selain itu state-machine lokal 5-tool yang transparan (input/output tiap langkah terlihat di trace).
            </NoteBox>
          </div>
        </Card>

        {/* Tool-call trace */}
        <Card>
          <CardHeader
            title="Tool-Call Trace"
            sub={result ? `${result.run_mode} · ${result.model_name} · ${result.duration_ms} ms · → ${result.account_number}` : "Input/output tiap tool call, terbuka penuh."}
            action={result && (
              <StatusPill tone={result.final_status === "STRONG_EVIDENCE" ? "bad" : result.final_status === "NORMAL" ? "ok" : result.final_status === "EXPIRED" ? "neutral" : "warn"}>
                {result.final_status === "NORMAL" ? "NORMAL" : evidenceLabel[result.final_status]}
              </StatusPill>
            )}
          />

          {running && (
            <div className="flex items-center gap-3 text-[13px] text-[#5b6476]">
              <CircleDashed className="h-5 w-5 animate-spin text-[#0a66c2]" /> Menjalankan tool calls… setiap langkah akan muncul dengan input/output & durasi.
            </div>
          )}

          {result && (
            <>
              <div className="rounded-[11px] bg-[#f7f8fb] p-3 text-[13px] leading-relaxed text-[#5b6476]">{result.summary}</div>
              {result.evidence_record && (
                <p className="mt-3 flex flex-wrap items-center gap-1.5 text-[12.5px] text-[#5b6476]">
                  Evidence record dibuat: <StatusPill tone={evidenceTone[result.evidence_record.status]}>{evidenceLabel[result.evidence_record.status]}</StatusPill>
                  <span>{result.evidence_record.extracted_summary ?? ""}</span>
                </p>
              )}
              {result.review_item && (
                <p className="mt-2 flex flex-wrap items-center gap-1.5 text-[12.5px] text-[#5b6476]">
                  Review item: <StatusPill tone="warn">{result.review_item.reason_type} · {result.review_item.status}</StatusPill> — tindak lanjuti di tab Antrean Peninjauan.
                </p>
              )}

              <ol className="mt-4">
                {result.tool_calls.map(tc => {
                  const open = openStep === tc.step;
                  return (
                    <li key={tc.step} className="border-t border-[#e6e9f0] first:border-t-0">
                      <button onClick={() => setOpenStep(open ? null : tc.step)} className="flex w-full flex-wrap items-center gap-2.5 py-3 text-left first:pt-[2px] hover:bg-[#f7f8fb] rounded-[10px] px-2 -mx-2">
                        <span className="flex h-[26px] w-[26px] flex-none items-center justify-center rounded-full bg-[#eaf2fc] text-[12px] font-extrabold text-[#0a66c2]">{tc.step}</span>
                        <Wrench className="h-4 w-4 flex-none text-[#8790a2]" />
                        <span className="font-mono text-[13px] font-bold text-[#101828]">{tc.tool_name}</span>
                        <span className="inline-flex h-[22px] items-center rounded-full bg-[#eef1f6] px-2 text-[11px] font-semibold text-[#5b6476]">{tc.duration_ms} ms</span>
                        <span className="ml-auto text-[#8790a2]">{open ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}</span>
                      </button>
                      {open && (
                        <div className="row-in mb-3 grid gap-3 rounded-[12px] border border-[#e6e9f0] bg-[#f7f8fb] p-3 md:grid-cols-2">
                          <div><div className="mb-1.5 text-[11px] font-bold tracking-wide text-[#8790a2]">INPUT</div><JsonView data={tc.input} /></div>
                          <div><div className="mb-1.5 text-[11px] font-bold tracking-wide text-[#8790a2]">OUTPUT</div><JsonView data={tc.output} /></div>
                        </div>
                      )}
                    </li>
                  );
                })}
              </ol>
              {result.tool_calls.length === 0 && <EmptyState>Agent tidak mengembalikan tool calls.</EmptyState>}
            </>
          )}

          {!result && !running && (
            <EmptyState icon={<Bot className="h-6 w-6 text-[#8790a2]" />}>
              Pilih kartu skenario atau dokumen sintetis, lalu klik <strong className="text-[#101828]">“Jalankan AI Evidence Agent”</strong> — trace tiap tool call akan muncul di sini.
            </EmptyState>
          )}
        </Card>
      </div>
    </div>
  );
}
