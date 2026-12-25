"use client";
import { Fragment, useCallback, useEffect, useState } from "react";
import { ScrollText, RefreshCw, ChevronDown, ChevronRight, Columns2, ShieldCheck, HeartHandshake, Filter } from "lucide-react";
import type { AuditLog, Role } from "@/lib/types";
import { api, ApiError } from "@/lib/api";
import { formatDateTime } from "@/lib/format";
import { Badge, Empty, JsonView, btnGhost, btnPrimary, cardCls, inputCls, labelCls } from "./ui";
import { cn } from "@/lib/utils";

const ACTOR_TONE: Record<string, "emerald"|"amber"|"red"|"blue"|"slate"> = { USER: "emerald", AI_AGENT: "blue", ENGINE: "amber", REVIEWER: "red" };

export default function AuditArchitectureTab({ role, notify, refreshKey }: { role: Role; notify: (m: string, ok?: boolean) => void; refreshKey: number }) {
  const [items, setItems] = useState<AuditLog[]>([]);
  const [actor, setActor] = useState("");
  const [action, setAction] = useState("");
  const [acct, setAcct] = useState("");
  const [loading, setLoading] = useState(false);
  const [open, setOpen] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try { const r = await api.getAuditLogs({ actor_type: actor || undefined, action: action || undefined, account_number: acct || undefined, limit: 100 }, role); setItems(r.items); }
    catch (e) { notify(e instanceof ApiError ? e.message : "Gagal memuat audit log.", false); }
    finally { setLoading(false); }
  }, [actor, action, acct, role, notify]);
  useEffect(() => { load(); }, [load, refreshKey]);

  return (
    <div className="space-y-5">
      {/* Architecture cards */}
      <div className="grid gap-3 lg:grid-cols-3">
        <article className={cn(cardCls, "p-5")}>
          <h3 className="flex items-center gap-2 font-bold"><Columns2 className="h-5 w-5 text-[#0F766E]" /> Decoupling: Agent Async vs Engine Sync</h3>
          <div className="mt-3 space-y-2 text-xs leading-relaxed text-slate-600">
            <p><span className="inline-flex rounded bg-blue-50 px-2 py-0.5 font-bold text-blue-700">AI Evidence Agent — async, di luar jalur uang</span><br />Membaca sumber sintetis yang terotorisasi, mengekstrak & memeriksa kualitas bukti, lalu menulis <em>evidence record</em> / antrean review. Boleh lambat, boleh gagal — tidak menyentuh saldo.</p>
            <p><span className="inline-flex rounded bg-amber-50 px-2 py-0.5 font-bold text-amber-800">Engine Deterministik — sync, di dalam transaksi DB</span><br />Memutuskan NORMAL / BELUM_PASTI / BUKTI_KUAT / EXPIRED_IGNORED murni dari status bukti terdaftar. <strong>Zero LLM call</strong>, dapat diaudit ulang baris per baris.</p>
          </div>
        </article>
        <article className={cn(cardCls, "p-5")}>
          <h3 className="flex items-center gap-2 font-bold"><ShieldCheck className="h-5 w-5 text-[#1D4ED8]" /> Guardrails</h3>
          <ul className="mt-3 list-disc space-y-1.5 pl-5 text-xs leading-relaxed text-slate-600">
            <li>Engine tidak pernah mengarang bukti — hanya status yang sudah tervalidasi reviewer/agent.</li>
            <li>Bukti <em>UNCERTAIN/EXPIRED</em> tidak pernah menahan uang secara otomatis; hanya <em>STRONG_EVIDENCE</em> yang berlaku.</li>
            <li>HELD tidak memindahkan saldo — UX non-judgmental: “jeda”, bukan “Anda melakukan penipuan”.</li>
            <li>Pemisahan peran: END_USER tidak bisa PATCH/DELETE/resolve (403); semua aksi governance tercatat.</li>
            <li>Idempotency-Key mencegah potong saldo ganda.</li>
          </ul>
        </article>
        <article className={cn(cardCls, "p-5")}>
          <h3 className="flex items-center gap-2 font-bold"><HeartHandshake className="h-5 w-5 text-[#B91C1C]" /> Ethics / Non-Goals</h3>
          <ul className="mt-3 list-disc space-y-1.5 pl-5 text-xs leading-relaxed text-slate-600">
            <li><strong>100% data sintetis</strong> — tidak ada rekening, nama, atau dokumen asli.</li>
            <li><strong>Bukan terapi kecanduan.</strong> Tidak ada klaim klinis “menyembuhkan gambling/compulsive spending”. REM TANGAN hanya menambah jeda refleksi sukarela.</li>
            <li>Transfer NORMAL <strong>bukan jaminan keamanan absolut</strong>.</li>
            <li>Pengguna selalu bisa membatalkan, meminta peninjauan, atau mematikan perlindungan.</li>
            <li>Manusia (reviewer) adalah pengambilan keputusan terakhir untuk bukti yang diragukan.</li>
          </ul>
        </article>
      </div>

      <section className={cn(cardCls, "p-5")}>
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="flex items-center gap-2 font-bold"><ScrollText className="h-5 w-5 text-slate-500" /> Audit Log <span className="font-normal text-slate-400">(append-only)</span></h2>
          <span className="ml-auto text-xs text-slate-400">{items.length} entri · GET /api/audit-logs</span>
        </div>
        <div className="mt-3 grid items-end gap-2 sm:grid-cols-[180px_1fr_200px_auto]">
          <div><label className={labelCls}><Filter className="mr-1 inline h-3 w-3" />actor_type</label>
            <select className={inputCls} value={actor} onChange={e => setActor(e.target.value)}>
              <option value="">Semua aktor</option>{["USER", "AI_AGENT", "ENGINE", "REVIEWER"].map(a => <option key={a} value={a}>{a}</option>)}
            </select></div>
          <div><label className={labelCls}>action (teks)</label><input className={inputCls} value={action} onChange={e => setAction(e.target.value)} placeholder="mis. transfer_created, protection_updated…" /></div>
          <div><label className={labelCls}>account_number</label><input className={inputCls} value={acct} onChange={e => setAcct(e.target.value)} placeholder="8801-0003" /></div>
          <button onClick={load} disabled={loading} className={cn(btnPrimary, "py-2")}><RefreshCw className={cn("h-4 w-4", loading && "animate-spin")} /> Terapkan Filter</button>
        </div>
        {loading ? <p className="mt-4 text-sm text-slate-500">Memuat audit log…</p> : items.length === 0 ? <div className="mt-4"><Empty>Belum ada entri audit dengan filter ini. Lakukan transfer / jalankan agent / ubah perlindungan, lalu muat ulang.</Empty></div> : (
          <div className="mt-3 overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead><tr className="border-b border-[#E2E8F0] text-xs text-slate-500"><th className="py-2 pr-3">Waktu</th><th className="pr-3">Aktor</th><th className="pr-3">Aksi</th><th className="pr-3">Nomor Rekening</th><th className="pr-3">Entitas</th><th /></tr></thead>
              <tbody>{items.map(log => {
                const payload = log.payload ?? log.details ?? null;
                const isOpen = open === log.id;
                return (
                  <Fragment key={log.id}>
                    <tr className="cursor-pointer border-b border-slate-100 hover:bg-slate-50" onClick={() => setOpen(isOpen ? null : log.id)}>
                      <td className="whitespace-nowrap py-2 pr-3 text-xs text-slate-500">{formatDateTime(log.created_at)}</td>
                      <td className="py-2 pr-3"><Badge tone={ACTOR_TONE[log.actor_type] ?? "slate"}>{log.actor_type}</Badge></td>
                      <td className="py-2 pr-3 font-mono text-xs font-semibold">{log.action}</td>
                      <td className="py-2 pr-3 font-mono text-xs">{log.account_number ?? "—"}</td>
                      <td className="py-2 pr-3 text-xs text-slate-500">{log.entity_type ? <>{log.entity_type}<br /><span className="font-mono text-[10px]">{String(log.entity_id ?? "").slice(0, 18)}…</span></> : "—"}</td>
                      <td className="py-2 text-slate-400">{isOpen ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}</td>
                    </tr>
                    {isOpen && <tr><td colSpan={6} className="bg-[#F6F8FB] p-3"><div className="mb-1.5 text-xs font-bold text-slate-500">PAYLOAD JSON</div><JsonView data={payload ?? { actor_id: log.actor_id ?? null, id: log.id }} /></td></tr>}
                  </Fragment>
                );
              })}</tbody>
            </table>
            <p className="mt-2 text-[11px] text-slate-400">Klik baris untuk memperluas payload JSON. Log bersifat append-only: koreksi & penghapusan bukti pun tercatat di sini.</p>
          </div>
        )}
      </section>
    </div>
  );
}
