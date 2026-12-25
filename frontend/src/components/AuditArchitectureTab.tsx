"use client";
import { Fragment, useCallback, useEffect, useState } from "react";
import { ScrollText, RefreshCw, ChevronDown, ChevronRight, Columns2, ShieldCheck, HeartHandshake, Filter } from "lucide-react";
import type { AuditLog, Role } from "@/lib/types";
import { api, ApiError } from "@/lib/api";
import { formatDateTime, type Tone } from "@/lib/format";
import { Card, CardHeader, DataTableWrap, EmptyState, JsonView, StatusPill, btnPrimary, inputCls, labelCls, tdCls, thCls } from "./ui";
import { cn } from "@/lib/utils";

const ACTOR_TONE: Record<string, Tone> = { USER: "ok", AI_AGENT: "info", ENGINE: "warn", REVIEWER: "bad" };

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
      {/* Architecture cards — clean white, no colored side stripes */}
      <div className="grid gap-4 lg:grid-cols-3">
        <Card>
          <h3 className="flex items-center gap-2 text-[15px] font-bold text-[#101828]"><Columns2 className="h-5 w-5 text-[#0a66c2]" /> Decoupling: Agent Async vs Engine Sync</h3>
          <div className="mt-3 space-y-3 text-[12.5px] leading-relaxed text-[#5b6476]">
            <p><StatusPill tone="info">AI Evidence Agent — async, di luar jalur uang</StatusPill><br /><span className="mt-1.5 block">Membaca sumber sintetis yang terotorisasi, mengekstrak & memeriksa kualitas bukti, lalu menulis <em>evidence record</em> / antrean review. Boleh lambat, boleh gagal — tidak menyentuh saldo.</span></p>
            <p><StatusPill tone="warn">Engine Deterministik — sync, di dalam transaksi DB</StatusPill><br /><span className="mt-1.5 block">Memutuskan NORMAL / BELUM_PASTI / BUKTI_KUAT / EXPIRED_IGNORED murni dari status bukti terdaftar. <strong className="text-[#101828]">Zero LLM call</strong>, dapat diaudit ulang baris per baris.</span></p>
          </div>
        </Card>
        <Card>
          <h3 className="flex items-center gap-2 text-[15px] font-bold text-[#101828]"><ShieldCheck className="h-5 w-5 text-[#0a66c2]" /> Guardrails</h3>
          <ul className="mt-3 list-disc space-y-1.5 pl-5 text-[12.5px] leading-relaxed text-[#5b6476]">
            <li>Engine tidak pernah mengarang bukti — hanya status yang sudah tervalidasi reviewer/agent.</li>
            <li>Bukti <em>UNCERTAIN/EXPIRED</em> tidak pernah menahan uang secara otomatis; hanya <em>STRONG_EVIDENCE</em> yang berlaku.</li>
            <li>HELD tidak memindahkan saldo — UX non-judgmental: “jeda”, bukan “Anda melakukan penipuan”.</li>
            <li>Pemisahan peran: END_USER tidak bisa PATCH/DELETE/resolve (403); semua aksi governance tercatat.</li>
            <li>Idempotency-Key mencegah potong saldo ganda.</li>
          </ul>
        </Card>
        <Card>
          <h3 className="flex items-center gap-2 text-[15px] font-bold text-[#101828]"><HeartHandshake className="h-5 w-5 text-[#0a66c2]" /> Ethics / Non-Goals</h3>
          <ul className="mt-3 list-disc space-y-1.5 pl-5 text-[12.5px] leading-relaxed text-[#5b6476]">
            <li><strong className="text-[#101828]">100% data sintetis</strong> — tidak ada rekening, nama, atau dokumen asli.</li>
            <li><strong className="text-[#101828]">Bukan terapi kecanduan.</strong> Tidak ada klaim klinis “menyembuhkan gambling/compulsive spending”. REM TANGAN hanya menambah jeda refleksi sukarela.</li>
            <li>Transfer NORMAL <strong className="text-[#101828]">bukan jaminan keamanan absolut</strong>.</li>
            <li>Pengguna selalu bisa membatalkan, meminta peninjauan, atau mematikan perlindungan.</li>
            <li>Manusia (reviewer) adalah pengambilan keputusan terakhir untuk bukti yang diragukan.</li>
          </ul>
        </Card>
      </div>

      {/* Audit log */}
      <Card>
        <CardHeader
          title={<span className="flex items-center gap-2"><ScrollText className="h-5 w-5 text-[#8790a2]" /> Audit Log <span className="font-medium text-[#8790a2]">(append-only)</span></span>}
          sub={`${items.length} entri · GET /api/audit-logs`}
          action={<StatusPill tone="neutral">Klik baris untuk payload</StatusPill>}
        />

        {/* .filter / .pilih controls */}
        <div className="flex flex-wrap items-end gap-2">
          <div>
            <label className={labelCls}><Filter className="mr-1 inline h-3 w-3" />actor_type</label>
            <div className="flex h-[40px] items-center gap-2 rounded-[11px] border border-[#e6e9f0] bg-white py-0 pl-3 pr-1.5 text-[12.5px] font-semibold text-[#8790a2] transition-colors hover:border-[#d7dce5] focus-within:border-[#0a66c2] focus-within:ring-[3px] focus-within:ring-[#eaf2fc]">
              <select className="h-[38px] cursor-pointer border-0 bg-transparent text-[13px] font-bold text-[#101828] outline-none" value={actor} onChange={e => setActor(e.target.value)} aria-label="Filter actor_type">
                <option value="">Semua aktor</option>{["USER", "AI_AGENT", "ENGINE", "REVIEWER"].map(a => <option key={a} value={a}>{a}</option>)}
              </select>
            </div>
          </div>
          <div className="min-w-[200px] flex-1">
            <label className={labelCls}>action (teks)</label>
            <input className={inputCls} value={action} onChange={e => setAction(e.target.value)} placeholder="mis. transfer_created, protection_updated…" />
          </div>
          <div className="min-w-[160px]">
            <label className={labelCls}>account_number</label>
            <input className={inputCls} value={acct} onChange={e => setAcct(e.target.value)} placeholder="8801-0003" />
          </div>
          <button onClick={load} disabled={loading} className={cn(btnPrimary, "px-4")}><RefreshCw className={cn("h-4 w-4", loading && "animate-spin")} /> Terapkan Filter</button>
        </div>

        {loading ? <p className="mt-4 text-sm text-[#8790a2]">Memuat audit log…</p> : items.length === 0 ? (
          <EmptyState icon={<ScrollText className="h-6 w-6 text-[#8790a2]" />} className="mt-2">Belum ada entri audit dengan filter ini. Lakukan transfer / jalankan agent / ubah perlindungan, lalu muat ulang.</EmptyState>
        ) : (
          <div className="mt-4">
            <DataTableWrap>
              <thead><tr><th className={thCls}>Waktu</th><th className={thCls}>Aktor</th><th className={thCls}>Aksi</th><th className={thCls}>Nomor Rekening</th><th className={thCls}>Entitas</th><th className={thCls} /></tr></thead>
              <tbody>{items.map(log => {
                const payload = log.payload ?? log.details ?? null;
                const isOpen = open === log.id;
                return (
                  <Fragment key={log.id}>
                    <tr className={cn("cursor-pointer hover:bg-[#f7f8fb]", isOpen && "bg-[#f7f8fb]")} onClick={() => setOpen(isOpen ? null : log.id)}>
                      <td className={cn(tdCls, "text-[12px] text-[#8790a2]")}>{formatDateTime(log.created_at)}</td>
                      <td className={tdCls}><StatusPill tone={ACTOR_TONE[log.actor_type] ?? "neutral"}>{log.actor_type}</StatusPill></td>
                      <td className={cn(tdCls, "font-mono text-[12.5px] font-semibold text-[#101828]")}>{log.action}</td>
                      <td className={cn(tdCls, "font-mono text-[12.5px]")}>{log.account_number ?? "—"}</td>
                      <td className={cn(tdCls, "text-[12px] text-[#8790a2]")}>{log.entity_type ? <>{log.entity_type}<br /><span className="font-mono text-[10px]">{String(log.entity_id ?? "").slice(0, 18)}…</span></> : "—"}</td>
                      <td className={cn(tdCls, "text-[#8790a2]")}>{isOpen ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}</td>
                    </tr>
                    {isOpen && <tr className="row-in"><td colSpan={6} className="bg-[#f7f8fb] p-3"><div className="mb-1.5 text-[11px] font-bold tracking-wide text-[#8790a2]">PAYLOAD JSON</div><JsonView data={payload ?? { actor_id: log.actor_id ?? null, id: log.id }} /></td></tr>}
                  </Fragment>
                );
              })}</tbody>
            </DataTableWrap>
            <p className="mt-2 text-[11.5px] text-[#8790a2]">Klik baris untuk memperluas payload JSON. Log bersifat append-only: koreksi & penghapusan bukti pun tercatat di sini.</p>
          </div>
        )}
      </Card>
    </div>
  );
}
