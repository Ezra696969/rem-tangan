"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import type { AgentTarget, CaseTarget, EvidenceRecord, EvidenceStatus, ReviewItem, Role, Transaction } from "@/lib/types";
import { api, ApiError } from "@/lib/api";
import { depositPages, destinationName, formatDate, formatIDR, holdLabel } from "@/lib/format";
import { cn } from "@/lib/utils";
import ProposalView from "./ProposalView";
import { Button, EmptyState, Field, Modal, Note, Panel, inputCls } from "./ui";

type Action = "APPROVE_STRONG" | "REJECT" | "REQUEST_RECHECK";
type Notify = (m: string, ok?: boolean) => void;
type Data = { reviews: ReviewItem[]; evidence: EvidenceRecord[]; targets: AgentTarget[] };

const EXAMPLE: Record<Action, string> = {
  APPROVE_STRONG: "Nomornya ada di dua halaman deposit",
  REJECT: "Buktinya belum cukup",
  REQUEST_RECHECK: "Kutipannya belum menyebut nama pemilik",
};
const STATUS_OPTIONS: Record<EvidenceStatus, string> = { STRONG_EVIDENCE: "Tahan", REJECTED: "Jangan tahan", UNCERTAIN: "Belum pasti", EXPIRED: "Kedaluwarsa" };

const card = "rounded-[18px] sm:p-[26px]";
const field = cn(inputCls, "sm:text-[15px]");
const heading = "text-[21px] font-bold leading-[1.35] tracking-[-0.01em] text-ink";
const message = (e: unknown, fallback: string) => (e instanceof ApiError ? e.message : fallback);

/** Alasan singkat di daftar kiri: kenapa kasus ini perlu diputuskan. */
function caseReason(r: ReviewItem): string {
  if (r.reason_type === "USER_DISPUTE") return "Pengguna minta ditinjau";
  if (r.evidence_record?.status === "REJECTED") return "Ada transfer baru ke sini";
  if (r.proposal?.verdict === "LIKELY_DEPOSIT") return `Ada di ${depositPages(r.proposal)} halaman deposit`;
  if (r.reason_type === "EXPIRED") return "Buktinya sudah lama";
  if (r.reason_type === "CONFLICT") return "Buktinya bertentangan";
  return "Buktinya belum cukup";
}

/** Formulir keputusan, muncul di dalam kasusnya. */
function DecisionForm({ action, name, isDispute, onSave, onCancel }: {
  action: Action; name: string; isDispute: boolean; onSave: (note: string, days: number) => Promise<void>; onCancel: () => void;
}) {
  const [note, setNote] = useState("");
  const [days, setDays] = useState("30");
  const [errors, setErrors] = useState<{ note?: string; days?: string }>({});
  const [busy, setBusy] = useState(false);
  const formRef = useRef<HTMLFormElement>(null);
  useEffect(() => { formRef.current?.querySelector("textarea")?.focus(); }, []);

  const hint = action === "REQUEST_RECHECK" ? "AI mencari sekali lagi. Bisa sampai dua menit."
    : action === "APPROVE_STRONG" ? "Pengirim akan membaca alasan ini."
    : isDispute ? "Pengguna akan membaca alasan ini." : undefined;

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const n = Number(days);
    const problems = {
      note: note.trim() ? undefined : "Tulis alasannya dulu.",
      days: action !== "APPROVE_STRONG" || (Number.isInteger(n) && n >= 1 && n <= 365) ? undefined : "Isi 1 sampai 365 hari.",
    };
    setErrors(problems);
    if (problems.note || problems.days) { formRef.current?.querySelector<HTMLElement>(problems.note ? "textarea" : "input")?.focus(); return; }
    setBusy(true);
    try { await onSave(note.trim(), action === "APPROVE_STRONG" ? n : 30); } finally { setBusy(false); }
  }

  return (
    <form ref={formRef} onSubmit={submit} noValidate aria-label={`${action === "APPROVE_STRONG" ? "Tahan" : action === "REJECT" ? "Jangan tahan" : "Cek ulang"} ${name}`} className="mt-3.5">
      <Field label="Alasan" error={errors.note} hint={hint}>
        {f => <textarea {...f} rows={2} className={cn(field, "py-3")} value={note} onChange={e => { setNote(e.target.value); setErrors({}); }} placeholder={EXAMPLE[action]} />}
      </Field>
      {action === "APPROVE_STRONG" && (
        <>
          <label className="mt-3.5 flex items-center gap-2.5 font-semibold text-ink">
            Berlaku
            <input type="number" min={1} max={365} inputMode="numeric" aria-invalid={errors.days ? true : undefined} aria-describedby={errors.days ? "berlaku-salah" : undefined} className={cn(field, "min-h-12 w-[84px]")} value={days} onChange={e => { setDays(e.target.value); setErrors({}); }} />
            hari
          </label>
          {errors.days && <p id="berlaku-salah" className="mt-1.5 text-[12.5px] text-bad">{errors.days}</p>}
        </>
      )}
      <div className="mt-[22px] flex flex-wrap items-center gap-5">
        <Button type="submit" size="lg" variant={action === "REJECT" ? "danger" : "primary"} disabled={busy}>{busy ? "Menyimpan…" : action === "REQUEST_RECHECK" ? "Cek ulang" : "Simpan"}</Button>
        <Button variant="link" className="text-[15px]" onClick={onCancel}>Batal</Button>
      </div>
    </form>
  );
}

function EditDialog({ evidence, name, role, onClose, onDone, notify }: { evidence: EvidenceRecord; name: string; role: Role; onClose: () => void; onDone: () => Promise<void>; notify: Notify }) {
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
      notify("Koreksi tersimpan."); onClose(); await onDone();
    } catch (err) { notify(message(err, "Koreksi gagal disimpan. Coba lagi."), false); setBusy(false); }
  }

  return (
    <Modal title={`Koreksi ${name}`} sub={evidence.account_number} onClose={onClose}>
      <form onSubmit={submit} noValidate className="grid gap-4">
        <Field label="Keputusan">{f => <select {...f} className={inputCls} value={status} onChange={e => setStatus(e.target.value as EvidenceStatus)}>{Object.entries(STATUS_OPTIONS).map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>}</Field>
        <Field label="Ringkasan bukti">{f => <textarea {...f} rows={3} className={cn(inputCls, "py-2.5")} value={summary} onChange={e => setSummary(e.target.value)} />}</Field>
        <Field label="Berlaku sampai">{f => <input {...f} type="datetime-local" className={inputCls} value={expires} onChange={e => setExpires(e.target.value)} />}</Field>
        <Field label="Alasan koreksi" error={error} hint="Tersimpan di audit log.">{f => <input {...f} name="alasan" className={inputCls} value={reason} onChange={e => { setReason(e.target.value); setError(null); }} placeholder="Tanggal di halaman aslinya salah baca" />}</Field>
        <div className="mt-2 flex flex-wrap gap-3">
          <Button type="submit" variant="primary" disabled={busy}>{busy ? "Menyimpan…" : "Simpan"}</Button>
          <Button onClick={onClose}>Batal</Button>
        </div>
      </form>
    </Modal>
  );
}

function toLocalInput(iso: string | null) {
  if (!iso) return "";
  const d = new Date(iso);
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
}

type Decided = { key: string; account: string; label: string; why: string; extra?: string; decidedAt?: string; evidence?: EvidenceRecord; proposal?: ReviewItem["proposal"] };

/** Satu baris per tujuan: catatan bukti yang berlaku sekarang, ditambah keputusan yang catatannya sudah tidak ada. */
function decidedRows({ reviews, evidence }: Data): Decided[] {
  const open = reviews.filter(r => r.status === "OPEN");
  const resolved = reviews.filter(r => r.status === "APPROVED" || r.status === "REJECTED")
    .sort((a, b) => String(b.resolved_at ?? "").localeCompare(String(a.resolved_at ?? "")));
  const rows: Decided[] = evidence
    .filter(e => e.status === "STRONG_EVIDENCE" || e.status === "REJECTED" || !open.some(r => r.evidence_id === e.id))
    .map(e => {
      const wanted = e.status === "REJECTED" ? "REJECTED" : "APPROVED";
      const last = resolved.find(r => r.account_number === e.account_number);
      const review = last?.status === wanted ? last : undefined;
      const summary = e.extracted_summary ?? "Ringkasan belum ditulis.";
      const why = (e.status === "REJECTED" && review?.reviewer_notes) || summary;
      return { key: e.id, account: e.account_number, label: holdLabel(e), why, extra: why === summary ? undefined : summary, decidedAt: review?.resolved_at as string | undefined, evidence: e, proposal: last?.proposal };
    });
  for (const r of resolved) {
    if (evidence.some(e => e.account_number === r.account_number) || rows.some(x => x.account === r.account_number)) continue;
    rows.push({ key: r.id, account: r.account_number, label: r.status === "APPROVED" ? "Bukti dihapus, tidak ditahan" : "Tidak ditahan", why: r.reviewer_notes ?? "", decidedAt: r.resolved_at as string | undefined, proposal: r.proposal });
  }
  return rows;
}

export default function ReviewerConsoleTab({ role, transactions, target, rechecking, onRechecking, onSwitchRole, onChanged, notify, refreshKey }: {
  role: Role; transactions: Transaction[]; target: CaseTarget | null;
  /** Disimpan di halaman, supaya cek ulang yang berjalan tetap terlihat setelah pindah layar. */
  rechecking: string | null; onRechecking: (id: string | null) => void;
  onSwitchRole: (r: Role) => void; onChanged: () => Promise<void>; notify: Notify; refreshKey: number;
}) {
  const [data, setData] = useState<Data | null>(null);
  const [loadError, setLoadError] = useState(false);
  const [showDecided, setShowDecided] = useState(!!target && !target.reviewId);
  const [selected, setSelected] = useState<string | null>(target?.reviewId ?? null);
  const [action, setAction] = useState<Action | null>(null);
  const [editing, setEditing] = useState<EvidenceRecord | null>(null);
  const [deleting, setDeleting] = useState<EvidenceRecord | null>(null);
  const [busy, setBusy] = useState(false);
  const pendingTarget = useRef(target);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const decidedTabRef = useRef<HTMLButtonElement>(null);
  const actionsRef = useRef<HTMLDivElement>(null);

  const load = useCallback(async () => {
    try {
      const [r, e, s] = await Promise.all([api.getReviews({}, role), api.getEvidence({}, role), api.getSyntheticSources(role)]);
      // Kasus yang dituju ternyata sudah diputuskan: buka di tab sebelahnya.
      const wanted = pendingTarget.current;
      pendingTarget.current = null;
      if (wanted?.reviewId && !r.items.some(x => x.id === wanted.reviewId && x.status === "OPEN")) setShowDecided(true);
      setData({ reviews: r.items, evidence: e.items, targets: s.targets });
      setLoadError(false);
    } catch { setLoadError(true); }
  }, [role]);
  useEffect(() => { load(); }, [load, refreshKey]);

  const canDecide = role !== "END_USER";
  const open = data?.reviews.filter(r => r.status === "OPEN") ?? [];
  const decided = data ? decidedRows(data) : [];
  const current = open.find(r => r.id === selected) ?? open[0];
  const nameOf = (account: string, proposal?: ReviewItem["proposal"]) => destinationName(account, data?.targets ?? [], proposal);

  const focusHeading = () => setTimeout(() => headingRef.current?.focus({ preventScroll: true }), 0);

  function pick(id: string) {
    setSelected(id); setAction(null);
    // Di layar kecil kasusnya ada di bawah daftar.
    if (window.matchMedia("(max-width: 819px)").matches) setTimeout(() => headingRef.current?.scrollIntoView({ block: "center" }), 0);
  }

  function closeForm() {
    const label = action;
    setAction(null);
    setTimeout(() => actionsRef.current?.querySelector<HTMLElement>(`[data-action="${label}"]`)?.focus(), 0);
  }

  async function decide(review: ReviewItem, note: string, days: number) {
    if (!action) return;
    const name = nameOf(review.account_number, review.proposal);
    if (action === "REQUEST_RECHECK") {
      setAction(null); onRechecking(review.id); focusHeading();
      try {
        const res = await api.resolveReview(review.id, { action, reviewer_notes: note, expires_days: days }, role);
        const next = res.agent_recheck?.review_item?.id;
        if (next) setSelected(cur => (cur === null || cur === review.id ? next : cur));
        notify(`Cek ulang ${name} selesai.${res.agent_recheck?.fallback_reason ? " AI tidak dipakai kali ini, jadi hasilnya lebih mudah keliru." : ""}${res.agent_recheck?.proposals.length ? "" : " Tidak ada bukti baru."}`);
      } catch (e) { notify(message(e, "Cek ulang gagal. Coba lagi."), false); }
      finally { onRechecking(null); await onChanged(); }
      return;
    }
    const strong = action === "APPROVE_STRONG";
    try {
      const res = await api.resolveReview(review.id, { action, reviewer_notes: note, expires_days: days }, role);
      const disputed = res.review.reason_type === "USER_DISPUTE" && transactions.find(t => t.id === review.transaction_id)?.status === "UNDER_REVIEW";
      notify(disputed
        ? strong ? "Tersimpan. Transfer yang ditinjau kembali ditahan." : "Tersimpan. Pengguna sekarang bisa melanjutkan transfernya."
        : strong ? `Tersimpan. Transfer berikutnya ke ${name} akan ditahan dulu.` : `Tersimpan. Transfer ke ${name} tidak ditahan.`);
      setAction(null); setSelected(null);
      await load(); focusHeading(); await onChanged();
    } catch (e) { notify(message(e, "Keputusan gagal disimpan. Coba lagi."), false); }
  }

  async function remove() {
    if (!deleting) return;
    setBusy(true);
    try { await api.deleteEvidence(deleting.id, role); notify("Bukti dihapus."); setDeleting(null); await load(); decidedTabRef.current?.focus(); await onChanged(); }
    catch (e) { notify(message(e, "Bukti gagal dihapus. Coba lagi."), false); }
    finally { setBusy(false); }
  }

  const tabCls = (on: boolean) => cn("-mb-px min-h-11 border-b-[3px] border-transparent font-semibold text-ink-2 transition-colors hover:text-ink", on && "border-accent text-accent hover:text-accent");

  return (
    <div className="text-[15px] leading-[1.5]">
      {!canDecide && (
        <div className="mb-3 flex flex-wrap items-center justify-between gap-x-6 gap-y-1">
          <p className="text-ink">Kamu cuma bisa melihat. Yang memutuskan peninjau.</p>
          <Button variant="link" className="text-[15px] text-ink" onClick={() => onSwitchRole("REVIEWER")}>Lihat sebagai peninjau</Button>
        </div>
      )}

      <div role="group" aria-label="Saring kasus" className="mb-5 flex gap-6 border-b border-ink/15">
        <button type="button" aria-pressed={!showDecided} className={tabCls(!showDecided)} onClick={() => { setShowDecided(false); setAction(null); }}>Menunggu{data && ` (${open.length})`}</button>
        <button ref={decidedTabRef} type="button" aria-pressed={showDecided} className={tabCls(showDecided)} onClick={() => { setShowDecided(true); setAction(null); }}>Sudah diputuskan{data && ` (${decided.length})`}</button>
      </div>

      {loadError ? (
        <Panel className={card}><EmptyState title="Daftar ini belum bisa dimuat" action={<Button size="sm" onClick={load}>Muat lagi</Button>}>Cek sambungan ke server.</EmptyState></Panel>
      ) : !data ? (
        <Panel className={card}><p className="text-ink-2">Memuat…</p></Panel>
      ) : showDecided ? (
        <Panel className={card}>
          {decided.length === 0 ? <p className="text-ink-2">Belum ada yang diputuskan.</p> : (
            <ul className="-my-2 divide-y divide-line-subtle">
              {decided.map(d => {
                const name = nameOf(d.account, d.proposal);
                return (
                  <li key={d.key}>
                    <details open={target?.account === d.account || undefined}>
                      <summary className="cursor-pointer break-words py-3 font-semibold text-ink-2 hover:text-accent">{name}: {d.label}</summary>
                      <div className="pb-3">
                        <p className="max-w-[62ch] break-words text-ink">{d.why}</p>
                        {d.extra && <p className="mt-1.5 max-w-[62ch] break-words text-ink-2">Catatan bukti: {d.extra}</p>}
                        <p className="mt-1.5 text-[13.5px] text-ink-2">{d.account}{d.decidedAt && `, diputuskan ${formatDate(d.decidedAt)}`}</p>
                        {canDecide && d.evidence && (
                          <div className="mt-1 flex gap-5">
                            <Button variant="link" className="text-[15px]" aria-label={`Koreksi ${name}`} onClick={() => setEditing(d.evidence!)}>Koreksi</Button>
                            <Button variant="link" className="text-[15px] text-bad" aria-label={`Hapus ${name}`} onClick={() => setDeleting(d.evidence!)}>Hapus</Button>
                          </div>
                        )}
                      </div>
                    </details>
                  </li>
                );
              })}
            </ul>
          )}
        </Panel>
      ) : !current ? (
        <Panel className={cn(card, "py-[60px] text-center sm:py-[60px]")}>
          <h2 ref={headingRef} tabIndex={-1} className={heading}>Sudah beres semua</h2>
          <p className="text-ink-2">Belum ada yang baru.</p>
        </Panel>
      ) : (
        <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-5 min-[820px]:grid-cols-[300px_minmax(0,1fr)]">
          <ul aria-label="Kasus yang menunggu" className="grid gap-1.5">
            {open.map(r => {
              const on = r.id === current.id;
              return (
                <li key={r.id}>
                  <button type="button" aria-current={on ? "true" : undefined} onClick={() => pick(r.id)}
                    className={cn("w-full rounded-[14px] border border-transparent px-4 py-3 text-start transition-colors", on ? "border-accent bg-surface" : "hover:bg-raised")}>
                    <span className="block break-words font-bold text-ink">{nameOf(r.account_number, r.proposal)}</span>
                    <span className="block text-[13.5px] text-ink-2">{rechecking === r.id ? "Sedang dicek ulang…" : caseReason(r)}</span>
                  </button>
                </li>
              );
            })}
          </ul>
          <CaseDetail key={current.id} review={current} name={nameOf(current.account_number, current.proposal)} transaction={transactions.find(t => t.id === current.transaction_id)} headingRef={headingRef}>
            {rechecking === current.id ? <p role="status" className="mt-[22px] font-semibold text-ink">AI sedang menyelidiki…</p>
              : !canDecide ? null
              : action ? <DecisionForm key={action} action={action} name={nameOf(current.account_number, current.proposal)} isDispute={current.reason_type === "USER_DISPUTE"} onSave={(note, days) => decide(current, note, days)} onCancel={closeForm} />
              : (
                <div ref={actionsRef} className="mt-[22px] flex flex-wrap items-center gap-x-5 gap-y-3">
                  <Button data-action="APPROVE_STRONG" variant="primary" size="lg" onClick={() => setAction("APPROVE_STRONG")}>Tahan</Button>
                  <Button data-action="REJECT" variant="danger" size="lg" onClick={() => setAction("REJECT")}>Jangan tahan</Button>
                  <Button data-action="REQUEST_RECHECK" variant="link" className="text-[15px]" disabled={!!rechecking} onClick={() => setAction("REQUEST_RECHECK")}>Cek ulang</Button>
                </div>
              )}
          </CaseDetail>
        </div>
      )}

      {editing && <EditDialog evidence={editing} name={nameOf(editing.account_number)} role={role} notify={notify} onClose={() => setEditing(null)} onDone={async () => { await load(); await onChanged(); }} />}
      {deleting && (
        <Modal title={`Hapus bukti ${nameOf(deleting.account_number)}?`} sub={deleting.account_number} onClose={() => setDeleting(null)}>
          <p className="text-[13.5px] text-ink-2">Transfer ke tujuan ini tidak akan ditahan lagi. Buktinya tidak bisa dikembalikan. Catatan penghapusannya tetap ada di audit log.</p>
          <div className="mt-6 flex flex-wrap gap-3">
            <Button variant="dangerSolid" disabled={busy} onClick={remove}>{busy ? "Menghapus…" : "Hapus"}</Button>
            <Button onClick={() => setDeleting(null)}>Batal</Button>
          </div>
        </Modal>
      )}
    </div>
  );
}

/** Akibat keputusan untuk transfer yang sedang ditinjau. */
function DisputeNote({ transaction }: { transaction?: Transaction }) {
  if (!transaction || transaction.status !== "UNDER_REVIEW") return <Note className="mt-4 text-[14px]">Pengguna minta ini ditinjau, tapi transfernya sudah tidak menunggu. Keputusanmu berlaku untuk transfer berikutnya.</Note>;
  return (
    <Note tone="hold" className="mt-4 [&>div]:text-[14px]">
      <p className="font-semibold">Pengguna minta {transaction.merchant_name ? "pembayaran" : "transfer"} {formatIDR(transaction.amount)} ini ditinjau. Uangnya belum terkirim.</p>
      <ul className="mt-1.5 list-disc ps-5">
        <li>Tahan: uangnya tetap ditahan sampai jedanya habis.</li>
        <li>Jangan tahan: pengguna bisa langsung mengirim.</li>
      </ul>
    </Note>
  );
}

function CaseDetail({ review, name, transaction, headingRef, children }: {
  review: ReviewItem; name: string; transaction?: Transaction; headingRef: React.Ref<HTMLHeadingElement>; children: React.ReactNode;
}) {
  const { proposal } = review;
  const recheck = review.reviewer_notes?.match(/\(Cek ulang AI: ([\s\S]*)\)$/)?.[1];
  // Usulan baru sudah tampil di atas sebagai alasan dan kutipan, jadi ringkasannya tidak diulang.
  const showRecheck = recheck && !recheck.endsWith("Menunggu keputusan peninjau.");
  return (
    <Panel className={card}>
      <p className="break-words text-ink-2">{name === review.account_number ? name : `${name}, ${review.account_number}`}</p>
      <h2 ref={headingRef} tabIndex={-1} className={heading}>{proposal?.verdict === "LIKELY_DEPOSIT" ? "Diduga tempat deposit judi" : "Belum jelas"}</h2>
      {proposal ? <ProposalView proposal={proposal} /> : (
        <p className="mt-2 max-w-[62ch] break-words text-ink">{review.evidence_record?.extracted_summary ?? "AI belum menyelidiki tujuan ini. Pilih Cek ulang."}</p>
      )}
      {showRecheck && <p className="mt-2 max-w-[62ch] break-words text-[13.5px] text-ink-2">Hasil cek ulang: {recheck}</p>}
      {review.reason_type === "USER_DISPUTE" && <DisputeNote transaction={transaction} />}
      {children}
    </Panel>
  );
}
