"use client";
import { useCallback, useEffect, useState } from "react";
import { Bot, Play, ChevronDown, ChevronRight, Wrench, CheckCircle2, ShieldCheck, CircleDashed, CircleAlert, Ban } from "lucide-react";
import type { AgentEvaluateResponse, Role, SyntheticSource } from "@/lib/types";
import { api, ApiError } from "@/lib/api";
import { formatDateTime, evidenceLabel, evidenceTone } from "@/lib/format";
import { Badge, Empty, JsonView, btnPrimary, cardCls, inputCls, labelCls } from "./ui";
import { cn } from "@/lib/utils";

const CARDS = [
  { acct: "8801-0001", title: "NORMAL", desc: "Tanpa bukti terdaftar — transfer langsung selesai.", tone: "emerald" as const, icon: <CheckCircle2 className="h-5 w-5 text-emerald-600" /> },
  { acct: "8801-0002", title: "BELUM PASTI / Konflik", desc: "Dokumen incomplete/conflict → antrean review, tidak auto-hold.", tone: "amber" as const, icon: <CircleAlert className="h-5 w-5 text-[#B45309]" /> },
  { acct: "8801-0003", title: "BUKTI KUAT", desc: "Bukti valid & belum kedaluwarsa → transfer HELD.", tone: "red" as const, icon: <ShieldCheck className="h-5 w-5 text-[#B91C1C]" /> },
  { acct: "8801-0004", title: "KEDALUWARSA", desc: "expires_at lampau → diabaikan engine, recheck queue.", tone: "slate" as const, icon: <Ban className="h-5 w-5 text-slate-400" /> },
];
const CAT_TONE: Record<string, "emerald"|"amber"|"red"|"blue"|"slate"> = { valid: "red", incomplete: "amber", conflict: "amber", expired: "slate", normal: "emerald" };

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
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {CARDS.map(c => (
          <button key={c.acct} onClick={() => { setSelectedAcct(c.acct); setSelectedDoc(""); }}
            className={cn(cardCls, "p-4 text-left transition hover:-translate-y-0.5 hover:shadow-md", selectedAcct === c.acct && !selectedDoc && "ring-2 ring-[#0F766E]")}>
            <div className="flex items-center justify-between"><span className="font-mono text-sm font-extrabold">{c.acct}</span>{c.icon}</div>
            <div className="mt-1 font-bold">{c.title}</div>
            <p className="mt-1 text-xs leading-relaxed text-slate-500">{c.desc}</p>
            <div className="mt-2"><Badge tone={c.tone}>{selectedAcct === c.acct && !selectedDoc ? "TERPILIH" : "PILIH SKENARIO"}</Badge></div>
          </button>
        ))}
      </div>

      <section className={cn(cardCls, "p-5")}>
        <h2 className="flex items-center gap-2 font-bold"><Bot className="h-5 w-5 text-[#1D4ED8]" /> Synthetic Sources Selector <span className="text-sm font-normal text-slate-400">({sources.length} dokumen terkurasi, 100% sintetis)</span></h2>
        <p className="mt-1 text-xs text-slate-500">Pilih dokumen spesifik untuk dievaluasi, atau kosongkan untuk menjalankan alur berbasis nomor rekening demo di atas.</p>
        <div className="mt-3 grid gap-3 sm:grid-cols-[220px_1fr]">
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
          <div className="mt-3 grid gap-2 md:grid-cols-2 xl:grid-cols-3">
            {shown.slice(0, 18).map(s => (
              <button key={s.doc_id} onClick={() => { setSelectedDoc(s.doc_id); setSelectedAcct(s.target_account_hint); }}
                className={cn("rounded-xl border p-3 text-left hover:border-[#0F766E]", selectedDoc === s.doc_id ? "border-[#0F766E] bg-teal-50 ring-1 ring-[#0F766E]" : "border-[#E2E8F0] bg-white")}>
                <div className="flex items-center gap-1.5"><span className="font-mono text-[11px] font-bold">{s.doc_id}</span><Badge tone={CAT_TONE[s.category] ?? "slate"}>{s.category}</Badge></div>
                <div className="mt-1 text-xs font-semibold leading-snug">{s.label}</div>
                <div className="mt-1 text-[11px] text-slate-400">{s.source_name} · {formatDateTime(s.published_at)} · → {s.target_account_hint} ({s.bank_hint})</div>
                <p className="mt-1.5 line-clamp-2 text-[11px] leading-relaxed text-slate-500">{s.raw_text}</p>
                <div className="mt-1.5 text-[10px] font-semibold text-emerald-700">{s.authorization_status}</div>
              </button>
            ))}
          </div>
        )}
        <div className="mt-4 flex flex-wrap items-center gap-3">
          <button disabled={running} onClick={run} className={cn(btnPrimary, "px-6 py-3 text-base")}>
            <Play className="h-5 w-5" /> {running ? "Agent berjalan…" : "Jalankan AI Evidence Agent"}
          </button>
          <span className="text-xs text-slate-500">POST /api/agent/evaluate — Gemini Function Calling bila kunci tersedia, selain itu state-machine lokal 5-tool yang transparan (input/output tiap langkah terlihat di bawah).</span>
        </div>
      </section>

      {running && <div className={cn(cardCls, "flex items-center gap-3 p-5 text-sm text-slate-500")}><CircleDashed className="h-5 w-5 animate-spin text-[#1D4ED8]" /> Menjalankan tool calls… setiap langkah akan muncul dengan input/output & durasi.</div>}

      {result && (
        <section className={cn(cardCls, "p-5")}>
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="font-bold">Tool-Call Trace Timeline</h2>
            <Badge tone={result.final_status === "STRONG_EVIDENCE" ? "red" : result.final_status === "NORMAL" ? "emerald" : result.final_status === "EXPIRED" ? "slate" : "amber"}>
              Keputusan akhir: {result.final_status === "NORMAL" ? "NORMAL" : evidenceLabel[result.final_status]}
            </Badge>
            <span className="text-xs text-slate-500">{result.run_mode} · {result.model_name} · {result.duration_ms} ms · → {result.account_number}</span>
          </div>
          <p className="mt-2 rounded-xl bg-[#F6F8FB] p-3 text-sm leading-relaxed text-slate-700">{result.summary}</p>
          {result.evidence_record && <p className="mt-2 text-xs text-slate-500">Evidence record dibuat: <Badge tone={evidenceTone[result.evidence_record.status]}>{evidenceLabel[result.evidence_record.status]}</Badge> {result.evidence_record.extracted_summary ?? ""}</p>}
          {result.review_item && <p className="mt-1 text-xs text-slate-500">Review item: <Badge tone="amber">{result.review_item.reason_type} · {result.review_item.status}</Badge> — tindak lanjuti di tab Reviewer Console.</p>}

          <ol className="mt-4 space-y-2">
            {result.tool_calls.map(tc => {
              const open = openStep === tc.step;
              return (
                <li key={tc.step} className="overflow-hidden rounded-xl border border-[#E2E8F0]">
                  <button onClick={() => setOpenStep(open ? null : tc.step)} className="flex w-full flex-wrap items-center gap-2 bg-white px-4 py-3 text-left hover:bg-slate-50">
                    <span className="flex h-7 w-7 items-center justify-center rounded-full bg-[#1D4ED8] text-xs font-extrabold text-white">{tc.step}</span>
                    <Wrench className="h-4 w-4 text-slate-400" />
                    <span className="font-mono text-sm font-bold">{tc.tool_name}</span>
                    <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-600">{tc.duration_ms} ms</span>
                    <span className="ml-auto text-slate-400">{open ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}</span>
                  </button>
                  {open && (
                    <div className="grid gap-3 border-t border-[#E2E8F0] bg-[#F6F8FB] p-4 md:grid-cols-2">
                      <div><div className="mb-1.5 text-xs font-bold text-slate-500">INPUT</div><JsonView data={tc.input} /></div>
                      <div><div className="mb-1.5 text-xs font-bold text-slate-500">OUTPUT</div><JsonView data={tc.output} /></div>
                    </div>
                  )}
                </li>
              );
            })}
          </ol>
          {result.tool_calls.length === 0 && <div className="mt-3"><Empty>Agent tidak mengembalikan tool calls.</Empty></div>}
        </section>
      )}
      {!result && !running && <section className={cn(cardCls, "p-5")}><Empty>Pilih kartu skenario atau dokumen sintetis, lalu klik <strong>“Jalankan AI Evidence Agent”</strong> — trace tiap tool call akan muncul di sini.</Empty></section>}
    </div>
  );
}
