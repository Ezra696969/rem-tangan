"use client";
import { useCallback, useEffect, useState } from "react";
import { ShieldAlert, Check, X, RefreshCw, Pencil, Trash2, UserCheck } from "lucide-react";
import type { EvidenceRecord, EvidenceStatus, ReviewStatus, Role } from "@/lib/types";
import { api, ApiError } from "@/lib/api";
import { formatDateTime, evidenceLabel, evidenceTone, reviewTone } from "@/lib/format";
import { Badge, Empty, btnGhost, btnPrimary, cardCls, inputCls, labelCls } from "./ui";
import { cn } from "@/lib/utils";

const FILTERS: (ReviewStatus | "")[] = ["", "OPEN", "APPROVED", "REJECTED", "RECHECK_REQUESTED"];
const REASON_LABEL: Record<string, string> = { INCOMPLETE: "Bukti tidak lengkap", CONFLICT: "Dokumen konflik", EXPIRED: "Bukti kedaluwarsa", USER_DISPUTE: "Sengketa pengguna" };

export default function ReviewerConsoleTab({ role, onSwitchRole, notify, refreshKey }: {
  role: Role; onSwitchRole: (r: Role) => void; notify: (m: string, ok?: boolean) => void; refreshKey: number;
}) {
  const [filter, setFilter] = useState<ReviewStatus | "">("OPEN");
  const [reviews, setReviews] = useState<Awaited<ReturnType<typeof api.getReviews>>["items"]>([]);
  const [evidence, setEvidence] = useState<EvidenceRecord[]>([]);
  const [loading, setLoading] = useState(false);
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [days, setDays] = useState<Record<string, string>>({});

  const [editing, setEditing] = useState<EvidenceRecord | null>(null);
  const [editStatus, setEditStatus] = useState<EvidenceStatus>("STRONG_EVIDENCE");
  const [editSummary, setEditSummary] = useState("");
  const [editExpires, setEditExpires] = useState("");
  const [editReason, setEditReason] = useState("");
  const [deleting, setDeleting] = useState<EvidenceRecord | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [r, e] = await Promise.all([api.getReviews({ status: filter }, role), api.getEvidence({}, role)]);
      setReviews(r.items); setEvidence(e.items);
    } catch (err) { notify(err instanceof ApiError ? err.message : "Gagal memuat antrean.", false); }
    finally { setLoading(false); }
  }, [filter, role, notify]);

  useEffect(() => { load(); }, [load, refreshKey]);

  async function resolve(id: string, action: "APPROVE_STRONG" | "REJECT" | "REQUEST_RECHECK") {
    const n = (notes[id] ?? "").trim();
    if (!n) { notify("reviewer_notes wajib diisi agar keputusan dapat diaudit.", false); return; }
    setBusy(true);
    try {
      const res = await api.resolveReview(id, { action, reviewer_notes: n, expires_days: parseInt(days[id] ?? "30", 10) || 30 }, role);
      notify(action === "APPROVE_STRONG" ? "Disetujui sebagai Bukti Kuat — engine kini akan menahan transfer ke nomor tsb." : action === "REJECT" ? "Review ditolak." : "Diminta cek ulang agen"+(res.agent_recheck ? ` · hasil agent: ${res.agent_recheck.final_status}` : ""));
      await load();
    } catch (e) { notify(e instanceof ApiError ? e.message : "Gagal resolve.", false); }
    finally { setBusy(false); }
  }

  async function saveEdit() {
    if (!editing) return;
    if (editReason.trim().length < 3) { notify("Alasan koreksi wajib (min. 3 karakter) — dicatat di audit log.", false); return; }
    setBusy(true);
    try {
      await api.patchEvidence(editing.id, { status: editStatus, extracted_summary: editSummary || null, expires_at: editExpires ? new Date(editExpires).toISOString() : null, reason: editReason.trim() }, role);
      notify("Bukti diperbarui."); setEditing(null); await load();
    } catch (e) { notify(e instanceof ApiError ? e.message : "Gagal koreksi bukti.", false); }
    finally { setBusy(false); }
  }
  async function doDelete() {
    if (!deleting) return; setBusy(true);
    try { await api.deleteEvidence(deleting.id, role); notify("Bukti dihapus (jejak penghapusan tetap di audit log)."); setDeleting(null); await load(); }
    catch (e) { notify(e instanceof ApiError ? e.message : "Gagal menghapus.", false); }
    finally { setBusy(false); }
  }

  const isEndUser = role === "END_USER";

  return (
    <div className="space-y-5">
      {isEndUser && (
        <div className="flex flex-wrap items-center gap-3 rounded-2xl border border-amber-300 bg-amber-50 p-4 text-amber-900">
          <ShieldAlert className="h-6 w-6 shrink-0 text-[#B45309]" />
          <div className="min-w-0 flex-1"><strong>Anda sedang berperan sebagai End-User.</strong><div className="text-sm text-amber-800/80">Backend menolak aksi reviewer (403): PATCH/DELETE evidence & resolve review memerlukan <code className="rounded bg-white px-1">X-Demo-Role: REVIEWER|ADMIN</code>. Baca (GET) tetap terbuka untuk transparansi demo.</div></div>
          <button onClick={() => onSwitchRole("REVIEWER")} className={btnPrimary}><UserCheck className="h-4 w-4" /> Beralih ke Reviewer</button>
        </div>
      )}

      <section className={cn(cardCls, "p-5")}>
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="font-bold">Antrean Peninjauan <span className="text-slate-400">(review_queue)</span></h2>
          <div className="ml-auto flex flex-wrap gap-1.5">
            {FILTERS.map(f => <button key={f || "ALL"} onClick={() => setFilter(f)} className={cn("rounded-full border px-3 py-1.5 text-xs font-semibold", filter === f ? "border-[#1D4ED8] bg-[#1D4ED8] text-white" : "border-slate-300 bg-white hover:border-[#1D4ED8]")}>{f || "SEMUA"}</button>)}
            <button onClick={load} disabled={loading} className={btnGhost}><RefreshCw className={cn("h-3.5 w-3.5", loading && "animate-spin")} /> Muat ulang</button>
          </div>
        </div>
        {loading ? <p className="mt-4 text-sm text-slate-500">Memuat…</p> : reviews.length === 0 ? <div className="mt-4"><Empty>Tidak ada item dengan status <strong>{filter || "apa pun"}</strong>. Jalankan AI Evidence Agent untuk nomor 8801-0002 / 8801-0004 atau transfer ke 8801-0002.</Empty></div> : (
          <ul className="mt-4 space-y-3">
            {reviews.map(r => (
              <li key={r.id} className="rounded-2xl border border-[#E2E8F0] p-4">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-mono font-bold">{r.account_number}</span>
                  <Badge tone={reviewTone[r.status]}>{r.status}</Badge>
                  <Badge tone="amber">{REASON_LABEL[r.reason_type] ?? r.reason_type} · {r.reason_type}</Badge>
                  <span className="text-xs text-slate-400">{formatDateTime(r.created_at)}</span>
                </div>
                {(r.agent_notes || r.ai_notes) && <p className="mt-2 rounded-lg bg-[#F6F8FB] p-2.5 text-xs leading-relaxed text-slate-600"><strong>Catatan AI:</strong> {String(r.agent_notes ?? r.ai_notes)}</p>}
                {r.evidence_record && <p className="mt-2 text-xs leading-relaxed text-slate-600"><strong>Bukti tertaut:</strong> <Badge tone={evidenceTone[r.evidence_record.status]}>{evidenceLabel[r.evidence_record.status]}</Badge> {r.evidence_record.extracted_summary ?? ""} <span className="text-slate-400">(berlaku s.d. {formatDateTime(r.evidence_record.expires_at)})</span></p>}
                {r.reviewer_notes && <p className="mt-2 text-xs text-slate-500"><strong>Catatan reviewer:</strong> {String(r.reviewer_notes)}</p>}
                {r.status === "OPEN" && (
                  <div className="mt-3 grid gap-2 sm:grid-cols-[1fr_140px_auto] sm:items-end">
                    <div><label className={labelCls}>Catatan reviewer (wajib)</label><input className={inputCls} value={notes[r.id] ?? ""} onChange={e => setNotes(s => ({ ...s, [r.id]: e.target.value }))} placeholder="Alasan keputusan…" /></div>
                    <div><label className={labelCls}>Berlaku (hari)</label><input className={inputCls} type="number" min={1} value={days[r.id] ?? "30"} onChange={e => setDays(s => ({ ...s, [r.id]: e.target.value }))} /></div>
                    <div className="flex flex-wrap gap-1.5">
                      <button disabled={busy || isEndUser} onClick={() => resolve(r.id, "APPROVE_STRONG")} className="inline-flex items-center gap-1 rounded-lg bg-[#B91C1C] px-3 py-2 text-xs font-bold text-white hover:bg-red-800 disabled:opacity-40"><Check className="h-3.5 w-3.5" /> Setujui sebagai Bukti Kuat</button>
                      <button disabled={busy || isEndUser} onClick={() => resolve(r.id, "REJECT")} className="inline-flex items-center gap-1 rounded-lg border border-red-200 bg-white px-3 py-2 text-xs font-bold text-red-700 hover:bg-red-50 disabled:opacity-40"><X className="h-3.5 w-3.5" /> Tolak</button>
                      <button disabled={busy || isEndUser} onClick={() => resolve(r.id, "REQUEST_RECHECK")} className={cn(btnGhost, "px-3 py-2 text-xs font-bold")}><RefreshCw className="h-3.5 w-3.5" /> Minta Cek Ulang Agen</button>
                    </div>
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className={cn(cardCls, "p-5")}>
        <h2 className="font-bold">Evidence Records <span className="text-slate-400">(CRUD — koreksi & hapus memerlukan REVIEWER/ADMIN)</span></h2>
        {evidence.length === 0 ? <div className="mt-4"><Empty>Belum ada evidence record. Jalankan agent pada 8801-0003 atau setujui review sebagai Bukti Kuat.</Empty></div> : (
          <div className="mt-3 overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead><tr className="border-b border-[#E2E8F0] text-xs text-slate-500"><th className="py-2 pr-3">Nomor</th><th className="pr-3">Status</th><th className="pr-3">Ringkasan</th><th className="pr-3">Sumber · Divalidasi oleh</th><th className="pr-3">Kedaluwarsa</th><th /></tr></thead>
              <tbody>{evidence.map(ev => (
                <tr key={ev.id} className="border-b border-slate-100 hover:bg-slate-50">
                  <td className="py-2 pr-3 font-mono font-bold">{ev.account_number}</td>
                  <td className="py-2 pr-3"><Badge tone={evidenceTone[ev.status]}>{evidenceLabel[ev.status]}</Badge></td>
                  <td className="max-w-[320px] py-2 pr-3 text-xs text-slate-600">{ev.extracted_summary ?? "—"}</td>
                  <td className="py-2 pr-3 text-xs text-slate-500">{String(ev.source_name ?? ev.source_doc_id ?? "—")}<br />{String(ev.validated_by ?? "—")}</td>
                  <td className="whitespace-nowrap py-2 pr-3 text-xs">{formatDateTime(ev.expires_at)}</td>
                  <td className="py-2"><div className="flex gap-1.5">
                    <button disabled={isEndUser} title={isEndUser ? "Beralih ke REVIEWER untuk mengoreksi" : "Koreksi Bukti"} onClick={() => { setEditing(ev); setEditStatus(ev.status); setEditSummary(ev.extracted_summary ?? ""); setEditExpires(ev.expires_at ? ev.expires_at.slice(0, 16) : ""); setEditReason(""); }} className={cn(btnGhost, "px-2.5 py-1.5 text-xs")}><Pencil className="h-3.5 w-3.5" /> Koreksi</button>
                    <button disabled={isEndUser} title={isEndUser ? "Beralih ke REVIEWER untuk menghapus" : "Hapus Bukti"} onClick={() => setDeleting(ev)} className="inline-flex items-center gap-1 rounded-lg border border-red-200 bg-white px-2.5 py-1.5 text-xs font-bold text-red-700 hover:bg-red-50 disabled:opacity-40"><Trash2 className="h-3.5 w-3.5" /> Hapus</button>
                  </div></td>
                </tr>
              ))}</tbody>
            </table>
          </div>
        )}
      </section>

      {editing && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="w-full max-w-lg rounded-2xl bg-white p-6 shadow-2xl">
            <h3 className="font-extrabold">Koreksi Bukti — <span className="font-mono">{editing.account_number}</span></h3>
            <div className="mt-4 space-y-3">
              <div><label className={labelCls}>Status</label><select className={inputCls} value={editStatus} onChange={e => setEditStatus(e.target.value as EvidenceStatus)}>
                {Object.entries(evidenceLabel).map(([v, l]) => <option key={v} value={v}>{v} — {l}</option>)}</select></div>
              <div><label className={labelCls}>Ringkasan hasil ekstraksi</label><textarea className={inputCls} rows={3} value={editSummary} onChange={e => setEditSummary(e.target.value)} /></div>
              <div><label className={labelCls}>Berlaku sampai (expires_at)</label><input className={inputCls} type="datetime-local" value={editExpires} onChange={e => setEditExpires(e.target.value)} /></div>
              <div><label className={labelCls}>Alasan koreksi (wajib, min. 3 karakter — tercatat di audit log)</label><input className={inputCls} value={editReason} onChange={e => setEditReason(e.target.value)} placeholder="mis. hasil verifikasi dokumen asli reviewer" /></div>
            </div>
            <div className="mt-4 flex gap-2"><button disabled={busy} onClick={saveEdit} className={btnPrimary}>Simpan Koreksi (PATCH)</button><button onClick={() => setEditing(null)} className={btnGhost}>Batal</button></div>
          </div>
        </div>
      )}
      {deleting && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl">
            <h3 className="font-extrabold text-red-700">Hapus bukti ini?</h3>
            <p className="mt-2 text-sm text-slate-600">Evidence untuk <strong className="font-mono">{deleting.account_number}</strong> ({evidenceLabel[deleting.status]}) akan dihapus. Penghapusan tetap tercatat di audit log (append-only) agar dapat ditelusuri.</p>
            <div className="mt-4 flex gap-2"><button disabled={busy} onClick={doDelete} className="inline-flex items-center gap-1.5 rounded-lg bg-[#B91C1C] px-4 py-2 text-sm font-bold text-white hover:bg-red-800 disabled:opacity-50">Ya, Hapus Bukti</button><button onClick={() => setDeleting(null)} className={btnGhost}>Batal</button></div>
          </div>
        </div>
      )}
    </div>
  );
}
