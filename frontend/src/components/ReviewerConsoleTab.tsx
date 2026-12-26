"use client";
import { useCallback, useEffect, useState } from "react";
import { UserCheck } from "lucide-react";
import type { EvidenceRecord, EvidenceStatus, ReviewItem, ReviewStatus, Role } from "@/lib/types";
import { api, ApiError } from "@/lib/api";
import { evidenceLabel, evidenceTone, formatDate, formatDateTime, reviewLabel, reviewTone } from "@/lib/format";
import { cn } from "@/lib/utils";
import ProposalView from "./ProposalView";
import { Button, EmptyState, Field, Modal, Note, Panel, PanelHeader, Segmented, Status, inputCls } from "./ui";

type Action = "APPROVE_STRONG" | "REJECT" | "REQUEST_RECHECK";
type Filter = ReviewStatus | "";

const FILTERS: { value: Filter; label: string }[] = [
  { value: "OPEN", label: "Menunggu" }, { value: "APPROVED", label: "Disetujui" }, { value: "REJECTED", label: "Ditolak" }, { value: "RECHECK_REQUESTED", label: "Dicek ulang" }, { value: "", label: "Semua" },
];
const REASON: Record<string, string> = { INCOMPLETE: "Bukti belum lengkap", CONFLICT: "Bukti saling bertentangan", EXPIRED: "Bukti kedaluwarsa", USER_DISPUTE: "Pengguna minta peninjauan", AI_PROPOSAL: "Usulan AI" };
const DECISION: Record<Action, { title: (target: string) => string; effect: string; example: string; button: string; done: string }> = {
  APPROVE_STRONG: { title: t => `Tetapkan bukti kuat untuk ${t}?`, effect: "Transfer berikutnya ke tujuan ini akan ditahan sementara, selama buktinya berlaku.", example: "Nomornya tertulis di dua halaman deposit yang berbeda", button: "Tetapkan bukti kuat", done: "Bukti kuat ditetapkan. Transfer berikutnya ke tujuan ini akan ditahan sementara." },
  REJECT: { title: t => `Tolak bukti untuk ${t}?`, effect: "Transfer ke tujuan ini tidak akan ditahan.", example: "Halamannya hanya membahas berita, bukan halaman deposit", button: "Tolak bukti", done: "Bukti ditolak. Transfer ke tujuan ini tidak akan ditahan." },
  REQUEST_RECHECK: { title: t => `Minta AI mengecek ulang ${t}?`, effect: "AI membaca halaman contoh sekali lagi, lalu hasilnya kembali ke antrean ini. Bisa makan waktu sampai dua menit.", example: "Kutipannya belum menyebut nama pemilik", button: "Cek ulang", done: "Cek ulang selesai." },
};

// Yang diputuskan selalu buktinya, bukan permintaannya. Kata "Setujui" di sini bisa terbaca terbalik.
const DISPUTE: Record<"APPROVE_STRONG" | "REJECT", { effect: string; button: string; done: string; label: string }> = {
  APPROVE_STRONG: { effect: "Transfer yang ditinjau kembali ditahan sampai jedanya habis. Transfer berikutnya ke tujuan ini juga ditahan sementara.", button: "Bukti tetap kuat", done: "Bukti tetap kuat. Transfer yang ditinjau kembali ditahan.", label: "Bukti tetap kuat" },
  REJECT: { effect: "Pengguna bisa langsung melanjutkan transfer yang ditinjau, dan transfer berikutnya ke tujuan ini tidak ditahan.", button: "Tolak bukti", done: "Bukti ditolak. Pengguna sekarang bisa melanjutkan transfernya.", label: "Bukti ditolak" },
};
const disputeText = (r: ReviewItem, action: string) => r.reason_type === "USER_DISPUTE" && (action === "APPROVE_STRONG" || action === "REJECT") ? DISPUTE[action] : null;
const STATUS_ACTION: Record<string, string> = { APPROVED: "APPROVE_STRONG", REJECTED: "REJECT" };

/** ISO dari server ke nilai input tanggal dalam jam setempat. */
function toLocalInput(iso: string | null) {
  if (!iso) return "";
  const d = new Date(iso);
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
}

function ResolveDialog({ review, action, role, onClose, onDone, notify }: { review: ReviewItem; action: Action; role: Role; onClose: () => void; onDone: () => Promise<void>; notify: (m: string, ok?: boolean) => void }) {
  const [note, setNote] = useState("");
  const [days, setDays] = useState("30");
  const [errors, setErrors] = useState<{ note?: string; days?: string }>({});
  const [busy, setBusy] = useState(false);
  const text = { ...DECISION[action], ...disputeText(review, action) };

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const n = Number(days);
    const problems = {
      note: note.trim() ? undefined : "Tulis alasan keputusanmu, supaya bisa ditelusuri nanti.",
      days: action !== "APPROVE_STRONG" || (Number.isInteger(n) && n >= 1 && n <= 365) ? undefined : "Isi angka 1 sampai 365.",
    };
    setErrors(problems);
    if (problems.note || problems.days) { (e.currentTarget as HTMLFormElement).querySelector<HTMLElement>(problems.note ? "textarea" : "input")?.focus(); return; }
    setBusy(true);
    try {
      const res = await api.resolveReview(review.id, { action, reviewer_notes: note.trim(), expires_days: n || 30 }, role);
      notify(res.agent_recheck ? `${text.done} ${res.agent_recheck.fallback_reason ? "Mode cadangan dipakai. " : ""}${res.agent_recheck.summary}` : text.done);
      onClose(); await onDone();
    } catch (err) { notify(err instanceof ApiError ? err.message : "Keputusan gagal disimpan. Coba lagi.", false); setBusy(false); }
  }

  return (
    <Modal title={text.title(review.account_number)} sub={text.effect} onClose={onClose}>
      <form onSubmit={submit} noValidate className="grid gap-4">
        <Field label="Alasan keputusan" error={errors.note} hint={disputeText(review, action) ? "Kalimat ini ditampilkan ke pengguna yang minta peninjauan." : action === "APPROVE_STRONG" ? "Kalimat ini ikut tampil ke pengirim saat transfernya ditahan." : undefined}>
          {f => <textarea {...f} rows={3} className={cn(inputCls, "py-2.5")} value={note} onChange={e => { setNote(e.target.value); setErrors({}); }} placeholder={text.example} />}
        </Field>
        {action === "APPROVE_STRONG" && (
          <Field label="Berlaku berapa hari" error={errors.days}>
            {f => <input {...f} type="number" min={1} max={365} inputMode="numeric" className={cn(inputCls, "max-w-32")} value={days} onChange={e => { setDays(e.target.value); setErrors({}); }} />}
          </Field>
        )}
        <div className="mt-2 flex flex-wrap gap-3">
          <Button type="submit" variant={action === "REJECT" ? "dangerSolid" : "primary"} disabled={busy}>{busy ? "Memproses…" : text.button}</Button>
          <Button onClick={onClose}>Batal</Button>
        </div>
      </form>
    </Modal>
  );
}

function EditDialog({ evidence, role, onClose, onDone, notify }: { evidence: EvidenceRecord; role: Role; onClose: () => void; onDone: () => Promise<void>; notify: (m: string, ok?: boolean) => void }) {
  const [status, setStatus] = useState<EvidenceStatus>(evidence.status);
  const [summary, setSummary] = useState(evidence.extracted_summary ?? "");
  const [expires, setExpires] = useState(toLocalInput(evidence.expires_at));
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (reason.trim().length < 3) { setError("Tulis alasan koreksi, minimal 3 huruf."); (e.currentTarget as HTMLFormElement).querySelector<HTMLElement>('[name="alasan"]')?.focus(); return; }
    setBusy(true);
    try {
      await api.patchEvidence(evidence.id, { status, extracted_summary: summary || null, expires_at: expires ? new Date(expires).toISOString() : null, reason: reason.trim() }, role);
      notify("Koreksi bukti disimpan."); onClose(); await onDone();
    } catch (err) { notify(err instanceof ApiError ? err.message : "Koreksi gagal disimpan. Coba lagi.", false); setBusy(false); }
  }

  return (
    <Modal title={`Koreksi bukti ${evidence.account_number}`} onClose={onClose}>
      <form onSubmit={submit} noValidate className="grid gap-4">
        <Field label="Status">{f => <select {...f} className={inputCls} value={status} onChange={e => setStatus(e.target.value as EvidenceStatus)}>{Object.entries(evidenceLabel).map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>}</Field>
        <Field label="Ringkasan bukti">{f => <textarea {...f} rows={3} className={cn(inputCls, "py-2.5")} value={summary} onChange={e => setSummary(e.target.value)} />}</Field>
        <Field label="Berlaku sampai">{f => <input {...f} type="datetime-local" className={inputCls} value={expires} onChange={e => setExpires(e.target.value)} />}</Field>
        <Field label="Alasan koreksi" error={error} hint="Tersimpan di audit log.">{f => <input {...f} name="alasan" className={inputCls} value={reason} onChange={e => { setReason(e.target.value); setError(null); }} placeholder="Tanggal di halaman aslinya salah baca" />}</Field>
        <div className="mt-2 flex flex-wrap gap-3">
          <Button type="submit" variant="primary" disabled={busy}>{busy ? "Menyimpan…" : "Simpan koreksi"}</Button>
          <Button onClick={onClose}>Batal</Button>
        </div>
      </form>
    </Modal>
  );
}

export default function ReviewerConsoleTab({ role, onSwitchRole, onChanged, notify, refreshKey }: {
  role: Role; onSwitchRole: (r: Role) => void; onChanged: () => Promise<void>; notify: (m: string, ok?: boolean) => void; refreshKey: number;
}) {
  const [filter, setFilter] = useState<Filter>("OPEN");
  const [reviews, setReviews] = useState<ReviewItem[]>([]);
  const [evidence, setEvidence] = useState<EvidenceRecord[]>([]);
  const [openCount, setOpenCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [resolving, setResolving] = useState<{ review: ReviewItem; action: Action } | null>(null);
  const [editing, setEditing] = useState<EvidenceRecord | null>(null);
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
      setReviews(r.items); setEvidence(e.items); setOpenCount((open ?? r).items.length);
    } catch (err) { notify(err instanceof ApiError ? err.message : "Antrean gagal dimuat. Coba lagi.", false); }
    finally { setLoading(false); }
  }, [filter, role, notify]);
  useEffect(() => { load(); }, [load, refreshKey]);

  const reload = useCallback(async () => { await Promise.all([load(), onChanged()]); }, [load, onChanged]);

  async function remove() {
    if (!deleting) return;
    setBusy(true);
    try { await api.deleteEvidence(deleting.id, role); notify("Bukti dihapus."); setDeleting(null); await reload(); }
    catch (e) { notify(e instanceof ApiError ? e.message : "Bukti gagal dihapus. Coba lagi.", false); }
    finally { setBusy(false); }
  }

  const canDecide = role !== "END_USER";
  const count = (s: EvidenceStatus) => evidence.filter(e => e.status === s).length;
  const stats = [
    { label: "Menunggu keputusan", value: openCount }, { label: "Bukti kuat", value: count("STRONG_EVIDENCE") },
    { label: "Belum pasti", value: count("UNCERTAIN") }, { label: "Kedaluwarsa", value: count("EXPIRED") },
  ];

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-6">
      {!canDecide && (
        <Note icon={<UserCheck className="h-[18px] w-[18px]" />} className="items-center">
          <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
            <p className="min-w-0 flex-1 basis-60">Sebagai pengguna, kamu bisa melihat antrean ini. Hanya peninjau yang bisa memutuskan.</p>
            <Button size="sm" onClick={() => onSwitchRole("REVIEWER")}>Lihat sebagai peninjau</Button>
          </div>
        </Note>
      )}

      <dl className="grid grid-cols-2 gap-x-6 gap-y-5 sm:grid-cols-4">
        {stats.map(s => <div key={s.label} className="flex flex-col-reverse justify-end gap-1"><dt className="text-[13px] text-ink-2">{s.label}</dt><dd className="text-[28px] font-medium leading-8">{s.value}</dd></div>)}
      </dl>

      <section aria-labelledby="judul-antrean">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
          <h2 id="judul-antrean" className="text-[17px] font-semibold leading-6">Usulan dan permintaan</h2>
          <Segmented<Filter> label="Saring antrean" value={filter} onChange={setFilter} options={FILTERS} />
        </div>
        {reviews.length === 0 ? (
          <Panel>
            {loading ? <p className="text-ink-2">Memuat antrean…</p> : (
              <EmptyState title={filter === "OPEN" ? "Tidak ada yang menunggu" : "Belum ada di bagian ini"} action={filter !== "" && <Button size="sm" onClick={() => setFilter("")}>Tampilkan semua</Button>}>Usulan baru muncul setelah AI Evidence Agent selesai menyelidiki, atau saat pengguna minta peninjauan.</EmptyState>
            )}
          </Panel>
        ) : (
          <ul className="grid gap-4" aria-busy={loading}>
            {reviews.map(r => (
              <li key={r.id}>
                <Panel className="grid grid-cols-[minmax(0,1fr)] gap-x-10 gap-y-6 lg:grid-cols-[minmax(0,1fr)_220px]">
                  {r.proposal ? <ProposalView proposal={r.proposal} /> : (
                    <div>
                      <h3 className="break-all font-mono text-[17px] font-medium leading-6">{r.account_number}</h3>
                      <p className="mt-1 max-w-[65ch] text-ink-2">{r.evidence_record?.extracted_summary ?? "Belum ada usulan AI untuk tujuan ini. Minta cek ulang supaya AI menyelidikinya."}</p>
                    </div>
                  )}
                  <div className="flex flex-col gap-4">
                    <div className="space-y-1 text-[13px] text-ink-2">
                      <Status tone={reviewTone[r.status]}>{disputeText(r, STATUS_ACTION[r.status])?.label ?? reviewLabel[r.status] ?? r.status}</Status>
                      <p>{REASON[r.reason_type] ?? r.reason_type}</p>
                      <p className="text-ink-3">{formatDateTime(r.created_at)}</p>
                      {r.evidence_record && <p className="pt-2">Bukti saat ini: {evidenceLabel[r.evidence_record.status].toLowerCase()}{r.evidence_record.expires_at && `, sampai ${formatDate(r.evidence_record.expires_at)}`}</p>}
                      {r.reviewer_notes && <p className="break-words pt-2 text-ink">{r.reviewer_notes}</p>}
                    </div>
                    {r.status === "OPEN" && canDecide && (
                      <div className="flex flex-wrap gap-2 lg:grid">
                        <Button variant="primary" onClick={() => setResolving({ review: r, action: "APPROVE_STRONG" })}>{disputeText(r, "APPROVE_STRONG")?.button ?? "Setujui"}</Button>
                        <Button variant="danger" onClick={() => setResolving({ review: r, action: "REJECT" })}>{disputeText(r, "REJECT")?.button ?? "Tolak"}</Button>
                        <Button onClick={() => setResolving({ review: r, action: "REQUEST_RECHECK" })}>Cek ulang AI</Button>
                      </div>
                    )}
                  </div>
                </Panel>
              </li>
            ))}
          </ul>
        )}
      </section>

      <Panel>
        <PanelHeader title="Bukti tercatat" sub="Catatan inilah yang dibaca sistem transfer, bukan jawaban AI" />
        {evidence.length === 0 ? <EmptyState title="Belum ada bukti">Bukti tercatat setelah peninjau menyetujui sebuah usulan.</EmptyState> : (
          <ul className="-my-4 divide-y divide-line">
            {evidence.map(ev => (
              <li key={ev.id} className="grid grid-cols-[minmax(0,1fr)] gap-x-6 gap-y-2 py-4 lg:grid-cols-[132px_minmax(0,1fr)_auto]">
                <div>
                  <p className="break-all font-mono text-[13px] leading-5">{ev.account_number}</p>
                  <Status tone={evidenceTone[ev.status]}>{evidenceLabel[ev.status]}</Status>
                </div>
                <div className="min-w-0">
                  <p className="break-words">{ev.extracted_summary ?? "Ringkasan belum ditulis"}</p>
                  <p className="mt-1 break-words text-[13px] text-ink-3">{String(ev.source_name ?? ev.source_doc_id ?? "Sumber tidak dicatat")}{ev.expires_at && `, berlaku sampai ${formatDate(ev.expires_at)}`}</p>
                </div>
                {canDecide && (
                  <div className="-ms-3 flex items-start lg:ms-0">
                    <Button size="sm" variant="quiet" aria-label={`Koreksi bukti ${ev.account_number}`} onClick={() => setEditing(ev)}>Koreksi</Button>
                    <Button size="sm" variant="quiet" aria-label={`Hapus bukti ${ev.account_number}`} className="text-bad hover:bg-bad-soft hover:text-bad" onClick={() => setDeleting(ev)}>Hapus</Button>
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
      </Panel>

      {resolving && <ResolveDialog {...resolving} role={role} notify={notify} onClose={() => setResolving(null)} onDone={reload} />}
      {editing && <EditDialog evidence={editing} role={role} notify={notify} onClose={() => setEditing(null)} onDone={reload} />}
      {deleting && (
        <Modal title={`Hapus bukti ${deleting.account_number}?`} onClose={() => setDeleting(null)}>
          <p className="text-ink-2">Transfer ke tujuan ini tidak akan ditahan lagi. Buktinya tidak bisa dikembalikan, tapi catatan penghapusannya tetap ada di audit log.</p>
          <div className="mt-6 flex flex-wrap gap-3">
            <Button variant="dangerSolid" disabled={busy} onClick={remove}>{busy ? "Menghapus…" : "Hapus bukti"}</Button>
            <Button onClick={() => setDeleting(null)}>Batal</Button>
          </div>
        </Modal>
      )}
    </div>
  );
}
