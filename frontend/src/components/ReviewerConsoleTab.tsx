"use client";
import { useCallback, useEffect, useMemo, useState } from "react";
import { ShieldAlert, Check, X, RefreshCw, Pencil, Trash2, UserCheck, Info, ClipboardCheck } from "lucide-react";
import type { EvidenceRecord, EvidenceStatus, ReviewItem, ReviewStatus, Role } from "@/lib/types";
import { api, ApiError } from "@/lib/api";
import { formatDateTime, evidenceLabel, evidenceTone, reviewTone, type Tone } from "@/lib/format";
import { Card, CardHeader, DataTableWrap, EmptyState, KpiCard, NoteBox, SegmentedControl, StatusPill, btnGhost, btnPrimary, inputCls, labelCls, modalOverlayCls, modalPanelCls, tdCls, thCls } from "./ui";
import { cn } from "@/lib/utils";

const FILTERS: (ReviewStatus | "")[] = ["", "OPEN", "APPROVED", "REJECTED", "RECHECK_REQUESTED"];
const REASON_LABEL: Record<string, string> = { INCOMPLETE: "Bukti tidak lengkap", CONFLICT: "Dokumen konflik", EXPIRED: "Bukti kedaluwarsa", USER_DISPUTE: "Sengketa pengguna" };
const ACTION_LABEL: Record<string, string> = { APPROVE_STRONG: "Setujui sebagai Bukti Kuat", REJECT: "Tolak review", REQUEST_RECHECK: "Minta cek ulang agen" };

export default function ReviewerConsoleTab({ role, onSwitchRole, notify, refreshKey }: {
  role: Role; onSwitchRole: (r: Role) => void; notify: (m: string, ok?: boolean) => void; refreshKey: number;
}) {
  const [filter, setFilter] = useState<ReviewStatus | "">("OPEN");
  const [reviews, setReviews] = useState<ReviewItem[]>([]);
  const [evidence, setEvidence] = useState<EvidenceRecord[]>([]);
  const [openCount, setOpenCount] = useState(0);
  const [loading, setLoading] = useState(false);
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [days, setDays] = useState<Record<string, string>>({});

  const [resolving, setResolving] = useState<{ review: ReviewItem; action: "APPROVE_STRONG" | "REJECT" | "REQUEST_RECHECK" } | null>(null);
  const [resNote, setResNote] = useState("");
  const [resDays, setResDays] = useState("30");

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
      const [r, e, open] = await Promise.all([
        api.getReviews({ status: filter }, role),
        api.getEvidence({}, role),
        filter === "OPEN" ? null : api.getReviews({ status: "OPEN" }, role),
      ]);
      setReviews(r.items); setEvidence(e.items);
      setOpenCount(filter === "OPEN" ? r.items.length : (open?.items.length ?? 0));
    } catch (err) { notify(err instanceof ApiError ? err.message : "Gagal memuat antrean.", false); }
    finally { setLoading(false); }
  }, [filter, role, notify]);

  useEffect(() => { load(); }, [load, refreshKey]);

  const counts = useMemo(() => ({
    strong: evidence.filter(e => e.status === "STRONG_EVIDENCE").length,
    uncertain: evidence.filter(e => e.status === "UNCERTAIN").length,
    expired: evidence.filter(e => e.status === "EXPIRED").length,
  }), [evidence]);

  function openResolve(review: ReviewItem, action: "APPROVE_STRONG" | "REJECT" | "REQUEST_RECHECK") {
    setResolving({ review, action });
    setResNote(notes[review.id] ?? "");
    setResDays(days[review.id] ?? "30");
  }

  async function resolve() {
    if (!resolving) return;
    const n = resNote.trim();
    if (!n) { notify("reviewer_notes wajib diisi agar keputusan dapat diaudit.", false); return; }
    setBusy(true);
    try {
      const res = await api.resolveReview(resolving.review.id, { action: resolving.action, reviewer_notes: n, expires_days: parseInt(resDays, 10) || 30 }, role);
      notify(resolving.action === "APPROVE_STRONG" ? "Disetujui sebagai Bukti Kuat — engine kini akan menahan transfer ke nomor tsb." : resolving.action === "REJECT" ? "Review ditolak." : "Diminta cek ulang agen" + (res.agent_recheck ? ` · hasil agent: ${res.agent_recheck.final_status}` : ""));
      setResolving(null); await load();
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
  const totalEvidence = evidence.length;

  return (
    <div className="space-y-5">
      {/* KPI strip — numbers always ink */}
      <div className="grid grid-cols-2 gap-4 xl:grid-cols-4">
        <KpiCard label="Menunggu Tinjauan" value={openCount} meta="review_queue · status OPEN" meterPercent={totalEvidence ? (openCount / Math.max(1, totalEvidence)) * 100 : 0} />
        <KpiCard label="Bukti Kuat" value={counts.strong} meta="STRONG_EVIDENCE terdaftar" />
        <KpiCard label="Belum Pasti" value={counts.uncertain} meta="UNCERTAIN — tidak auto-hold" />
        <KpiCard label="Kedaluwarsa" value={counts.expired} meta="EXPIRED — diabaikan engine" />
      </div>

      {isEndUser && (
        <NoteBox icon={<ShieldAlert className="h-5 w-5 text-[#b86e00]" />} className="items-center bg-white shadow-[0_1px_2px_rgba(16,24,40,0.04)] ring-1 ring-[#e6e9f0]">
          <div className="flex flex-wrap items-center gap-3">
            <div className="min-w-0 flex-1 text-[13px] text-[#5b6476]">
              <strong className="text-[#101828]">Anda sedang berperan sebagai End-User.</strong>{" "}
              Backend menolak aksi reviewer (403): PATCH/DELETE evidence & resolve review memerlukan <code className="rounded bg-[#f7f8fb] px-1">X-Demo-Role: REVIEWER|ADMIN</code>. Baca (GET) tetap terbuka untuk transparansi demo.
            </div>
            <button onClick={() => onSwitchRole("REVIEWER")} className={cn(btnPrimary, "h-[36px] px-3 text-[12.5px]")}><UserCheck className="h-4 w-4" /> Beralih ke Reviewer</button>
          </div>
        </NoteBox>
      )}

      {/* review_queue table */}
      <Card>
        <CardHeader
          title={<span>Antrean Peninjauan <span className="font-medium text-[#8790a2]">(review_queue)</span></span>}
          sub={`${reviews.length} item · filter ${filter || "SEMUA"}`}
          action={
            <div className="flex flex-wrap items-center gap-2">
              <SegmentedControl<ReviewStatus | "">
                ariaLabel="Filter status review"
                value={filter}
                onChange={setFilter}
                options={FILTERS.map(f => ({ value: f, label: f === "" ? "Semua" : f === "OPEN" ? "Menunggu" : f === "APPROVED" ? "Disetujui" : f === "REJECTED" ? "Ditolak" : "Cek Ulang" }))}
              />
              <button onClick={load} disabled={loading} className={cn(btnGhost, "h-[36px] px-3")}><RefreshCw className={cn("h-3.5 w-3.5", loading && "animate-spin")} /> Muat ulang</button>
            </div>
          }
        />
        {loading ? <p className="text-sm text-[#8790a2]">Memuat…</p> : reviews.length === 0 ? (
          <EmptyState icon={<ClipboardCheck className="h-6 w-6 text-[#8790a2]" />}>Tidak ada item dengan status <strong>{filter || "apa pun"}</strong>. Jalankan AI Evidence Agent untuk nomor 8801-0002 / 8801-0004 atau transfer ke 8801-0002.</EmptyState>
        ) : (
          <DataTableWrap>
            <thead><tr>
              <th className={thCls}>Nomor</th><th className={thCls}>Status</th><th className={thCls}>Alasan</th><th className={thCls}>Catatan AI / Bukti tertaut</th><th className={thCls}>Dibuat</th><th className={thCls}>Keputusan</th>
            </tr></thead>
            <tbody>
              {reviews.map(r => (
                <tr key={r.id} className="hover:bg-[#f7f8fb]">
                  <td className={cn(tdCls, "font-mono font-bold text-[#101828]")}>{r.account_number}</td>
                  <td className={tdCls}><StatusPill tone={reviewTone[r.status]}>{r.status}</StatusPill></td>
                  <td className={cn(tdCls, "whitespace-normal")}>
                    <div className="text-[#101828]">{REASON_LABEL[r.reason_type] ?? r.reason_type}</div>
                    <div className="text-[11px] text-[#8790a2]">{r.reason_type}</div>
                  </td>
                  <td className={cn(tdCls, "max-w-[340px] whitespace-normal text-[12.5px] leading-relaxed text-[#5b6476]")}>
                    {(r.agent_notes || r.ai_notes) && <div><strong className="text-[#101828]">Catatan AI:</strong> {String(r.agent_notes ?? r.ai_notes)}</div>}
                    {r.evidence_record && (
                      <div className="mt-1">
                        <StatusPill tone={evidenceTone[r.evidence_record.status] as Tone}>{evidenceLabel[r.evidence_record.status]}</StatusPill>{" "}
                        <span>{r.evidence_record.extracted_summary ?? ""}</span>{" "}
                        <span className="text-[#8790a2]">(berlaku s.d. {formatDateTime(r.evidence_record.expires_at)})</span>
                      </div>
                    )}
                    {r.reviewer_notes && <div className="mt-1 text-[#8790a2]"><strong>Catatan reviewer:</strong> {String(r.reviewer_notes)}</div>}
                    {!r.agent_notes && !r.ai_notes && !r.evidence_record && "—"}
                  </td>
                  <td className={cn(tdCls, "text-[12px] text-[#8790a2]")}>{formatDateTime(r.created_at)}</td>
                  <td className={tdCls}>
                    {r.status === "OPEN" ? (
                      <div className="flex flex-wrap gap-1.5">
                        <button disabled={busy || isEndUser} title={isEndUser ? "Beralih ke REVIEWER untuk memutuskan" : ACTION_LABEL.APPROVE_STRONG} onClick={() => openResolve(r, "APPROVE_STRONG")}
                          className="inline-flex h-[34px] items-center gap-1 rounded-[10px] bg-[#0a66c2] px-3 text-[12px] font-bold text-white hover:bg-[#08559f] disabled:opacity-40"><Check className="h-3.5 w-3.5" /> Setujui Bukti Kuat</button>
                        <button disabled={busy || isEndUser} title={isEndUser ? "Beralih ke REVIEWER untuk memutuskan" : ACTION_LABEL.REJECT} onClick={() => openResolve(r, "REJECT")}
                          className="inline-flex h-[34px] items-center gap-1 rounded-[10px] border border-[#e6e9f0] bg-white px-3 text-[12px] font-bold text-[#d23a2e] hover:bg-[#fdecea] disabled:opacity-40"><X className="h-3.5 w-3.5" /> Tolak</button>
                        <button disabled={busy || isEndUser} title={isEndUser ? "Beralih ke REVIEWER untuk memutuskan" : ACTION_LABEL.REQUEST_RECHECK} onClick={() => openResolve(r, "REQUEST_RECHECK")}
                          className={cn(btnGhost, "h-[34px] px-3 text-[12px] font-bold")}><RefreshCw className="h-3.5 w-3.5" /> Cek Ulang Agen</button>
                      </div>
                    ) : <span className="text-[12px] text-[#8790a2]">Selesai</span>}
                  </td>
                </tr>
              ))}
            </tbody>
          </DataTableWrap>
        )}
        <NoteBox icon={<Info className="h-4 w-4" />} className="mt-4">
          Keputusan membutuhkan <code>reviewer_notes</code> dan tercatat di audit log. “Setujui sebagai Bukti Kuat” membuat engine menahan transfer berikutnya ke nomor tersebut.
        </NoteBox>
      </Card>

      {/* evidence_records table */}
      <Card>
        <CardHeader title={<span>Evidence Records <span className="font-medium text-[#8790a2]">(koreksi & hapus memerlukan REVIEWER/ADMIN)</span></span>} sub={`${evidence.length} record`} />
        {evidence.length === 0 ? (
          <EmptyState icon={<ClipboardCheck className="h-6 w-6 text-[#8790a2]" />}>Belum ada evidence record. Jalankan agent pada 8801-0003 atau setujui review sebagai Bukti Kuat.</EmptyState>
        ) : (
          <DataTableWrap>
            <thead><tr><th className={thCls}>Nomor</th><th className={thCls}>Status</th><th className={thCls}>Ringkasan</th><th className={thCls}>Sumber · Divalidasi oleh</th><th className={thCls}>Kedaluwarsa</th><th className={thCls}>Aksi</th></tr></thead>
            <tbody>{evidence.map(ev => (
              <tr key={ev.id} className="hover:bg-[#f7f8fb]">
                <td className={cn(tdCls, "font-mono font-bold text-[#101828]")}>{ev.account_number}</td>
                <td className={tdCls}><StatusPill tone={evidenceTone[ev.status]}>{evidenceLabel[ev.status]}</StatusPill></td>
                <td className={cn(tdCls, "max-w-[320px] whitespace-normal text-[12.5px] text-[#5b6476]")}>{ev.extracted_summary ?? "—"}</td>
                <td className={cn(tdCls, "text-[12px] text-[#8790a2]")}>{String(ev.source_name ?? ev.source_doc_id ?? "—")}<br />{String(ev.validated_by ?? "—")}</td>
                <td className={cn(tdCls, "text-[12px]")}>{formatDateTime(ev.expires_at)}</td>
                <td className={tdCls}><div className="flex gap-1.5">
                  <button disabled={isEndUser} title={isEndUser ? "Beralih ke REVIEWER untuk mengoreksi" : "Koreksi Bukti (PATCH)"} onClick={() => { setEditing(ev); setEditStatus(ev.status); setEditSummary(ev.extracted_summary ?? ""); setEditExpires(ev.expires_at ? ev.expires_at.slice(0, 16) : ""); setEditReason(""); }} className={cn(btnGhost, "h-[34px] px-2.5 text-[12px]")}><Pencil className="h-3.5 w-3.5" /> Koreksi</button>
                  <button disabled={isEndUser} title={isEndUser ? "Beralih ke REVIEWER untuk menghapus" : "Hapus Bukti (DELETE)"} onClick={() => setDeleting(ev)} className="inline-flex h-[34px] items-center gap-1 rounded-[10px] border border-[#e6e9f0] bg-white px-2.5 text-[12px] font-bold text-[#d23a2e] hover:bg-[#fdecea] disabled:opacity-40"><Trash2 className="h-3.5 w-3.5" /> Hapus</button>
                </div></td>
              </tr>
            ))}</tbody>
          </DataTableWrap>
        )}
      </Card>

      {/* Resolve modal */}
      {resolving && (
        <div className={modalOverlayCls} role="dialog" aria-modal="true">
          <div className={cn(modalPanelCls, "max-w-lg")}>
            <div className="flex items-start justify-between gap-3">
              <div>
                <StatusPill tone={resolving.action === "APPROVE_STRONG" ? "info" : resolving.action === "REJECT" ? "bad" : "warn"}>{ACTION_LABEL[resolving.action]}</StatusPill>
                <h3 className="mt-2 text-[16px] font-extrabold text-[#101828]">Keputusan review — <span className="font-mono">{resolving.review.account_number}</span></h3>
                <p className="text-[12.5px] text-[#8790a2]">{REASON_LABEL[resolving.review.reason_type] ?? resolving.review.reason_type} · {resolving.review.reason_type} · dibuat {formatDateTime(resolving.review.created_at)}</p>
              </div>
              <button onClick={() => setResolving(null)} className="grid h-[30px] w-[30px] flex-none place-items-center rounded-[8px] text-[#8790a2] hover:bg-[#f7f8fb] hover:text-[#101828]" aria-label="Tutup dialog"><X className="h-5 w-5" /></button>
            </div>
            <div className="mt-4 space-y-3">
              <div><label className={labelCls}>Catatan reviewer (wajib)</label>
                <input className={inputCls} value={resNote} onChange={e => { setResNote(e.target.value); setNotes(s => ({ ...s, [resolving.review.id]: e.target.value })); }} placeholder="Alasan keputusan…" /></div>
              <div><label className={labelCls}>Berlaku (hari)</label>
                <input className={inputCls} type="number" min={1} value={resDays} onChange={e => { setResDays(e.target.value); setDays(s => ({ ...s, [resolving.review.id]: e.target.value })); }} /></div>
              {resolving.action === "APPROVE_STRONG" && <NoteBox icon={<Info className="h-4 w-4" />}>Engine akan menahan transfer berikutnya ke nomor ini selama bukti kuat berlaku.</NoteBox>}
            </div>
            <div className="mt-4 flex gap-2">
              <button disabled={busy} onClick={resolve} className={btnPrimary}>{busy ? "Memproses…" : ACTION_LABEL[resolving.action]}</button>
              <button onClick={() => setResolving(null)} className={btnGhost}>Batal</button>
            </div>
          </div>
        </div>
      )}

      {/* PATCH modal */}
      {editing && (
        <div className={modalOverlayCls} role="dialog" aria-modal="true">
          <div className={cn(modalPanelCls, "max-w-lg")}>
            <div className="flex items-start justify-between gap-3">
              <div>
                <StatusPill tone="info">Koreksi bukti · PATCH</StatusPill>
                <h3 className="mt-2 text-[16px] font-extrabold text-[#101828]">Koreksi Bukti — <span className="font-mono">{editing.account_number}</span></h3>
              </div>
              <button onClick={() => setEditing(null)} className="grid h-[30px] w-[30px] flex-none place-items-center rounded-[8px] text-[#8790a2] hover:bg-[#f7f8fb] hover:text-[#101828]" aria-label="Tutup dialog"><X className="h-5 w-5" /></button>
            </div>
            <div className="mt-4 space-y-3">
              <div><label className={labelCls}>Status</label><select className={inputCls} value={editStatus} onChange={e => setEditStatus(e.target.value as EvidenceStatus)}>
                {Object.entries(evidenceLabel).map(([v, l]) => <option key={v} value={v}>{v} — {l}</option>)}</select></div>
              <div><label className={labelCls}>Ringkasan hasil ekstraksi</label><textarea className={cn(inputCls, "h-auto py-2")} rows={3} value={editSummary} onChange={e => setEditSummary(e.target.value)} /></div>
              <div><label className={labelCls}>Berlaku sampai (expires_at)</label><input className={inputCls} type="datetime-local" value={editExpires} onChange={e => setEditExpires(e.target.value)} /></div>
              <div><label className={labelCls}>Alasan koreksi (wajib, min. 3 karakter — tercatat di audit log)</label><input className={inputCls} value={editReason} onChange={e => setEditReason(e.target.value)} placeholder="mis. hasil verifikasi dokumen asli reviewer" /></div>
            </div>
            <div className="mt-4 flex gap-2"><button disabled={busy} onClick={saveEdit} className={btnPrimary}>Simpan Koreksi (PATCH)</button><button onClick={() => setEditing(null)} className={btnGhost}>Batal</button></div>
          </div>
        </div>
      )}

      {/* DELETE modal */}
      {deleting && (
        <div className={modalOverlayCls} role="dialog" aria-modal="true">
          <div className={cn(modalPanelCls, "max-w-md")}>
            <StatusPill tone="bad">Hapus bukti · DELETE</StatusPill>
            <h3 className="mt-2 text-[16px] font-extrabold text-[#101828]">Hapus bukti ini?</h3>
            <p className="mt-2 text-[13px] leading-relaxed text-[#5b6476]">Evidence untuk <strong className="font-mono text-[#101828]">{deleting.account_number}</strong> ({evidenceLabel[deleting.status]}) akan dihapus. Penghapusan tetap tercatat di audit log (append-only) agar dapat ditelusuri.</p>
            <div className="mt-4 flex gap-2">
              <button disabled={busy} onClick={doDelete} className="inline-flex h-[40px] items-center gap-1.5 rounded-[11px] bg-[#d23a2e] px-4 text-[13px] font-bold text-white hover:bg-[#b92f24] disabled:opacity-50">Ya, Hapus Bukti</button>
              <button onClick={() => setDeleting(null)} className={btnGhost}>Batal</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
