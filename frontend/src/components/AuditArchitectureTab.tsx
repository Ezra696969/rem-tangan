"use client";
import { useCallback, useEffect, useState } from "react";
import { Bot, ChevronDown, Cog, User, UserCheck } from "lucide-react";
import type { AuditLog } from "@/lib/types";
import { api, ApiError } from "@/lib/api";
import { actorLabel, formatDateTime, type Tone } from "@/lib/format";
import { cn } from "@/lib/utils";
import { Button, EmptyState, Field, IconTile, JsonView, Panel, PanelHeader, inputCls } from "./ui";

const DUTIES: { who: string; tone: Tone; icon: typeof Bot; does: string; limit: string }[] = [
  { who: "Penyelidik AI", tone: "info", icon: Bot, does: "Membaca halaman contoh, lalu mengusulkan tujuan yang dicurigai beserta kutipannya.", limit: "Tidak bisa menahan transfer atau menyentuh saldo." },
  { who: "Peninjau", tone: "wait", icon: UserCheck, does: "Memilih Tahan, Jangan tahan, atau Cek ulang.", limit: "Setiap keputusan wajib disertai alasan." },
  { who: "Sistem transfer", tone: "ok", icon: Cog, does: "Menahan transfer kalau ada bukti kuat yang masih berlaku.", limit: "Berjalan otomatis tanpa AI. Bukti belum pasti atau kedaluwarsa tidak menahan uang." },
  { who: "Pengguna", tone: "neutral", icon: User, does: "Menyalakan perlindungan sendiri. Saat ditahan, bisa menunggu jeda lalu kirim, membatalkan, atau minta ditinjau.", limit: "Tidak bisa mengubah bukti atau melewati jeda." },
];
const ACTOR_STYLE: Record<string, { tone: Tone; icon: typeof Bot }> = {
  AI_AGENT: { tone: "info", icon: Bot },
  REVIEWER: { tone: "wait", icon: UserCheck },
  ENGINE: { tone: "ok", icon: Cog },
  USER: { tone: "neutral", icon: User },
};
const LIMITS = [
  "Semua rekening, nama, dan halaman di sini fiktif.",
  "Tujuan tanpa bukti belum tentu aman.",
  "Ini jeda sukarela, bukan terapi kecanduan dan bukan pengganti psikolog.",
  "Uang yang ditahan tidak pernah terkirim sendiri, dan menekan tombol dua kali tidak memotong saldo dua kali.",
];
const ACTIONS: Record<string, string> = {
  TRANSFER_PROCESSED: "Transfer diproses",
  TRANSACTION_CANCELLED: "Transfer dibatalkan",
  TRANSACTION_RESUMED: "Transfer dilanjutkan pengguna",
  TRANSACTION_REVIEW_REQUESTED: "Peninjauan diminta",
  EXPIRED_EVIDENCE_IGNORED_SUGGEST_RECHECK: "Bukti kedaluwarsa diabaikan",
  PROPOSAL_SUBMITTED: "Usulan dikirim ke peninjau",
  FALLBACK_USED: "Mode cadangan dipakai",
  "TOOL_CALL:search_pages": "Mencari halaman",
  "TOOL_CALL:read_page": "Membaca halaman",
  "TOOL_CALL:check_past_decisions": "Mengecek keputusan lama",
  "TOOL_CALL:propose_destination": "Menyusun usulan",
  "TOOL_CALL:finish_without_proposal": "Selesai tanpa usulan",
  REVIEW_RESOLVED: "Usulan diputuskan",
  REVIEW_RECHECK_REQUESTED: "Cek ulang diminta",
  EVIDENCE_UPDATED: "Bukti dikoreksi",
  EVIDENCE_DELETED: "Bukti dihapus",
  PROTECTION_SETTINGS_UPDATED: "Perlindungan diubah",
  DEMO_RESET_ALL: "Demo direset",
  DEMO_RESET_BALANCE: "Saldo diisi ulang",
};

function actionLabel(log: AuditLog) {
  const label = ACTIONS[log.action] ?? log.action;
  return log.merchant_name ? label.replace(/^Transfer/, "Pembayaran") : label;
}

export default function AuditArchitectureTab({ notify, refreshKey }: { notify: (m: string, ok?: boolean) => void; refreshKey: number }) {
  const [items, setItems] = useState<AuditLog[]>([]);
  const [actor, setActor] = useState("");
  const [action, setAction] = useState("");
  const [draft, setDraft] = useState("");
  const [account, setAccount] = useState("");
  const [loading, setLoading] = useState(true);
  const [open, setOpen] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try { setItems((await api.getAuditLogs({ actor_type: actor, action, account_number: account, limit: 100 })).items); }
    catch (e) { notify(e instanceof ApiError ? e.message : "Audit log gagal dimuat. Coba lagi.", false); }
    finally { setLoading(false); }
  }, [actor, action, account, notify]);
  useEffect(() => { load(); }, [load, refreshKey]);

  const filtered = !!(actor || action || account);
  const clear = () => { setActor(""); setAction(""); setAccount(""); setDraft(""); };

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-6">
      <Panel>
        <PanelHeader title="Pembagian tugas" sub="AI, manusia, dan sistem transfer sengaja dipisah" />
        <div className="grid divide-y divide-line-subtle sm:grid-cols-2 sm:gap-x-8 sm:divide-y-0">
          {DUTIES.map((d, idx) => {
            const Icon = d.icon;
            return (
              <div key={d.who} className={cn("flex items-start gap-3 py-4", idx >= 2 && "sm:border-t sm:border-line-subtle")}>
                <IconTile tone={d.tone}><Icon className="h-[18px] w-[18px]" /></IconTile>
                <div className="min-w-0 flex-1">
                  <h3 className="font-display text-[18px] leading-6 text-ink">{d.who}</h3>
                  <p className="mt-0.5 text-[13px] text-ink">{d.does}</p>
                  <p className="mt-0.5 text-[12.5px] text-ink-3">{d.limit}</p>
                </div>
              </div>
            );
          })}
        </div>
        <h3 className="mt-5 border-t border-line-subtle pt-5 font-display text-[17px] leading-6 text-ink">Batas simulasi ini</h3>
        <ul className="mt-2 grid list-disc gap-x-10 gap-y-1.5 ps-5 text-[13px] text-ink-2 marker:text-ink-2 md:grid-cols-2">{LIMITS.map(l => <li key={l}>{l}</li>)}</ul>
      </Panel>

      <Panel>
        <PanelHeader title="Catatan kejadian" sub="Terbaru di atas, paling banyak 100 catatan" action={filtered && <Button size="sm" variant="soft" onClick={clear}>Hapus saringan</Button>} />
        <form onSubmit={e => { e.preventDefault(); if (draft.trim() === account) load(); else setAccount(draft.trim()); }} className="mb-6 grid items-end gap-3 sm:grid-cols-2 lg:grid-cols-[180px_minmax(0,1fr)_minmax(0,1fr)_auto]">
          <Field label="Pelaku">{f => <select {...f} className={inputCls} value={actor} onChange={e => setActor(e.target.value)}><option value="">Semua</option>{Object.entries(actorLabel).map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>}</Field>
          <Field label="Kejadian">{f => <select {...f} className={inputCls} value={action} onChange={e => setAction(e.target.value)}><option value="">Semua</option>{Object.entries(ACTIONS).map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>}</Field>
          <Field label="Rekening atau ID merchant">{f => <input {...f} autoComplete="off" spellCheck={false} placeholder="8801-0003" className={cn(inputCls, "font-mono")} value={draft} onChange={e => setDraft(e.target.value)} />}</Field>
          <Button type="submit" variant="primary" className="min-h-11">Cari</Button>
        </form>

        {items.length === 0 ? (loading ? <p className="text-ink-2">Memuat catatan…</p> : (
          <EmptyState title={filtered ? "Tidak ada catatan yang cocok" : "Belum ada catatan"} action={filtered && <Button size="sm" variant="soft" onClick={clear}>Hapus saringan</Button>}>
            {filtered ? "Coba saringan lain. Nomor tujuan perlu ditulis lengkap." : "Catatan akan muncul setelah ada transfer, penyelidikan, atau keputusan."}
          </EmptyState>
        )) : (
          <ul className="-my-2 divide-y divide-line-subtle" aria-busy={loading}>
            {items.map(log => {
              const isOpen = open === log.id;
              const style = ACTOR_STYLE[log.actor_type] ?? { tone: "neutral" as Tone, icon: User };
              const Icon = style.icon;
              return (
                <li key={log.id}>
                  <button type="button" aria-expanded={isOpen} onClick={() => setOpen(isOpen ? null : log.id)}
                    className="grid w-full grid-cols-[auto_minmax(0,1fr)_16px] items-center gap-x-3 gap-y-0.5 rounded-lg px-2 py-3 text-start transition-colors hover:bg-surface-tint md:grid-cols-[auto_164px_minmax(0,1fr)_168px_16px]">
                    <IconTile tone={style.tone} className="h-8 w-8 rounded-md"><Icon className="h-4 w-4" /></IconTile>
                    <span className="col-start-2 row-start-2 text-[12px] text-ink-3 md:col-start-2 md:row-start-1">{formatDateTime(log.created_at, true)}</span>
                    <span className="col-start-2 row-start-1 min-w-0 md:col-start-3">
                      <span className="break-words font-semibold text-ink">{actionLabel(log)}</span>
                      <span className="ms-2 text-[12.5px] font-normal text-ink-2">{actorLabel[log.actor_type] ?? log.actor_type}</span>
                    </span>
                    <span className="col-start-2 row-start-3 min-w-0 text-[12.5px] text-ink-2 empty:hidden md:col-start-4 md:row-start-1 md:text-end">{log.merchant_name && <span className="block break-words font-medium text-ink">{log.merchant_name}</span>}{log.account_number && <span className="break-all font-mono">{log.account_number}</span>}</span>
                    <ChevronDown className={cn("col-start-3 row-start-1 h-4 w-4 text-ink-3 transition-transform duration-150 md:col-start-5", isOpen && "rotate-180")} />
                  </button>
                  {isOpen && (
                    <div className="px-2 pb-3.5 pt-1 md:ps-13">
                      <p className="mb-1.5 break-all font-mono text-[11.5px] text-ink-3">{log.action}{log.entity_type && `, ${log.entity_type} ${log.entity_id ?? ""}`}</p>
                      <JsonView data={log.payload ?? log.details ?? { id: log.id, actor_id: log.actor_id ?? null }} />
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </Panel>
    </div>
  );
}
