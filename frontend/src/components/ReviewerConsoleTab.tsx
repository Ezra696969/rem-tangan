"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import type { AgentTarget, CaseTarget, EvidenceRecord, EvidenceStatus, ReviewItem } from "@/lib/types";
import { api, ApiError } from "@/lib/api";
import { depositPages, destinationName, formatDate, formatDateTime, formatIDR, holdLabel, isHolding } from "@/lib/format";
import { cn } from "@/lib/utils";
import ProposalView from "./ProposalView";
import { Button, EmptyState, Field, Modal, Note, Panel, Segmented, Status, inputCls } from "./ui";

type Action = "APPROVE_STRONG" | "REJECT" | "REQUEST_RECHECK";
type Notify = (m: string, ok?: boolean) => void;
type Data = { reviews: ReviewItem[]; evidence: EvidenceRecord[]; targets: AgentTarget[] };

const REJECT_REASONS = [
  "Bukti tidak cukup",
  "Rekening tidak cocok",
  "Sumber tidak valid",
  "Bukti kedaluwarsa",
] as const;

const REASON_LABEL: Record<ReviewItem["reason_type"], string> = {
  CONFLICT: "Konflik bukti",
  INCOMPLETE: "Bukti belum lengkap",
  EXPIRED: "Bukti kedaluwarsa",
  USER_DISPUTE: "Diminta pengguna",
  AI_PROPOSAL: "Usulan AI",
};

const EXAMPLE: Record<Action, string> = {
  APPROVE_STRONG: "Nomor rekening tercantum di dua halaman deposit berbeda",
  REJECT: "Pilih alasan cepat di atas atau tulis penjelasan",
  REQUEST_RECHECK: "Kutipan belum menyebut nama pemilik rekening",
};
const STATUS_OPTIONS: Record<EvidenceStatus, string> = {
  STRONG_EVIDENCE: "Tahan",
  REJECTED: "Jangan tahan",
  UNCERTAIN: "Belum pasti",
  EXPIRED: "Kedaluwarsa",
};

const errMsg = (e: unknown, fallback: string) => (e instanceof ApiError ? e.message : fallback);

/** Alasan ringkas di daftar kiri: kenapa kasus ini perlu diputuskan. */
function caseReason(r: ReviewItem): string {
  if (r.reason_type === "USER_DISPUTE") return "Pengguna minta ditinjau";
  if (r.evidence_record?.status === "REJECTED") return "Ada transfer baru ke sini";
  if (r.proposal?.verdict === "LIKELY_DEPOSIT") return `Ada di ${depositPages(r.proposal)} halaman deposit`;
  if (r.reason_type === "EXPIRED") return "Buktinya sudah lama";
  if (r.reason_type === "CONFLICT") return "Buktinya saling bertentangan";
  return "Buktinya belum cukup";
}

function toLocalInput(iso: string | null) {
  if (!iso) return "";
  const d = new Date(iso);
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
}

/** Form keputusan manusia yang muncul di dalam kartu kasus. */
function DecisionForm({ action, name, isDispute, onSave, onCancel }: {
  action: Action; name: string; isDispute: boolean; onSave: (note: string, days: number) => Promise<void>; onCancel: () => void;
}) {
  const [note, setNote] = useState("");
  const [days, setDays] = useState("30");
  const [errors, setErrors] = useState<{ note?: string; days?: string }>({});
  const [busy, setBusy] = useState(false);
  const formRef = useRef<HTMLFormElement>(null);
  useEffect(() => { formRef.current?.querySelector("textarea")?.focus(); }, []);

  const hint = action === "REQUEST_RECHECK"
    ? "AI akan mencari ulang. Bisa memakan waktu sampai dua menit."
    : action === "APPROVE_STRONG"
      ? "Menandai tujuan sebagai bukti kuat berdasarkan kriteria sistem. Alasan ini dibaca pengirim saat transfer ditahan."
      : isDispute ? "Alasan ini akan dibaca oleh pengguna." : "Alasan penolakan tercatat di audit log.";

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const n = Number(days);
    const problems = {
      note: note.trim() ? undefined : "Tulis alasan terlebih dulu.",
      days: action !== "APPROVE_STRONG" || (Number.isInteger(n) && n >= 1 && n <= 365) ? undefined : "Isi antara 1 sampai 365 hari.",
    };
    setErrors(problems);
    if (problems.note || problems.days) {
      formRef.current?.querySelector<HTMLElement>(problems.note ? "textarea" : "input")?.focus();
      return;
    }
    setBusy(true);
    try { await onSave(note.trim(), action === "APPROVE_STRONG" ? n : 30); } finally { setBusy(false); }
  }

  const labelAction = action === "APPROVE_STRONG" ? "Tahan" : action === "REJECT" ? "Jangan tahan" : "Cek ulang";

  return (
    <form ref={formRef} onSubmit={submit} noValidate aria-label={`${labelAction} ${name}`} className="mt-5 border-t border-line-subtle pt-4">
      {action === "REJECT" && (
        <div className="mb-3.5">
          <p className="mb-2 text-[12.5px] font-semibold text-ink-2">Alasan cepat</p>
          <div role="group" aria-label="Pilihan alasan penolakan" className="flex flex-wrap gap-2">
            {REJECT_REASONS.map(reason => {
              const selected = note.trim() === reason || note.trim().startsWith(`${reason}:`);
              return (
                <button
                  key={reason}
                  type="button"
                  aria-pressed={selected}
                  onClick={() => { setNote(reason); setErrors({}); formRef.current?.querySelector("textarea")?.focus(); }}
                  className={cn(
                    "min-h-8 rounded-lg border px-2.5 py-1 text-[12.5px] font-semibold transition-colors",
                    selected
                      ? "border-bad bg-bad-soft text-bad"
                      : "border-line bg-surface-tint text-ink-2 hover:border-ink/50 hover:text-ink",
                  )}
                >
                  {reason}
                </button>
              );
            })}
          </div>
        </div>
      )}
      <Field label="Alasan keputusan" error={errors.note} hint={hint}>
        {f => (
          <textarea
            {...f}
            rows={2}
            className={cn(inputCls, "py-2.5")}
            value={note}
            onChange={e => { setNote(e.target.value); setErrors({}); }}
            placeholder={EXAMPLE[action]}
          />
        )}
      </Field>
      {action === "APPROVE_STRONG" && (
        <div className="mt-3.5">
          <label className="flex flex-wrap items-center gap-2.5 text-[14px] font-semibold text-ink">
            Berlaku selama
            <input
              type="number"
              min={1}
              max={365}
              inputMode="numeric"
              aria-invalid={errors.days ? true : undefined}
              aria-describedby={errors.days ? "berlaku-salah" : undefined}
              className={cn(inputCls, "w-[88px]")}
              value={days}
              onChange={e => { setDays(e.target.value); setErrors({}); }}
            />
            hari
          </label>
          {errors.days && <p id="berlaku-salah" className="mt-1.5 text-[12.5px] text-bad">{errors.days}</p>}
        </div>
      )}
      <div className="mt-5 flex flex-wrap items-center gap-4">
        <Button type="submit" size="lg" variant={action === "REJECT" ? "danger" : "primary"} disabled={busy}>
          {busy ? "Menyimpan…" : action === "REQUEST_RECHECK" ? "Cek ulang sekarang" : "Simpan keputusan"}
        </Button>
        <Button variant="link" onClick={onCancel}>Batal</Button>
      </div>
    </form>
  );
}

function EditDialog({ evidence, name, onClose, onDone, notify }: {
  evidence: EvidenceRecord; name: string; onClose: () => void; onDone: () => Promise<void>; notify: Notify;
}) {
  const [status, setStatus] = useState<EvidenceStatus>(evidence.status);
  const [summary, setSummary] = useState(evidence.extracted_summary ?? "");
  const [expires, setExpires] = useState(toLocalInput(evidence.expires_at));
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (reason.trim().length < 3) {
      setError("Tulis alasan koreksi, minimal 3 huruf.");
      (e.currentTarget as HTMLFormElement).querySelector<HTMLElement>('[name="alasan"]')?.focus();
      return;
    }
    setBusy(true);
    try {
      await api.patchEvidence(evidence.id, {
        status,
        extracted_summary: summary || null,
        expires_at: expires ? new Date(expires).toISOString() : null,
        reason: reason.trim(),
      });
      notify("Koreksi tersimpan.");
      onClose();
      await onDone();
    } catch (err) {
      notify(errMsg(err, "Koreksi gagal disimpan. Coba lagi."), false);
      setBusy(false);
    }
  }

  return (
    <Modal title={`Koreksi ${name}`} sub={evidence.account_number} onClose={onClose}>
      <form onSubmit={submit} noValidate className="grid gap-4">
        <Field label="Keputusan">{f => <select {...f} className={inputCls} value={status} onChange={e => setStatus(e.target.value as EvidenceStatus)}>{Object.entries(STATUS_OPTIONS).map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>}</Field>
        <Field label="Ringkasan bukti">{f => <textarea {...f} rows={3} className={cn(inputCls, "py-2.5")} value={summary} onChange={e => setSummary(e.target.value)} />}</Field>
        <Field label="Berlaku sampai">{f => <input {...f} type="datetime-local" className={inputCls} value={expires} onChange={e => setExpires(e.target.value)} />}</Field>
        <Field label="Alasan koreksi" error={error} hint="Akan tercatat di audit log.">{f => <input {...f} name="alasan" className={inputCls} value={reason} onChange={e => { setReason(e.target.value); setError(null); }} placeholder="Tanggal pada halaman asli salah terbaca" />}</Field>
        <div className="mt-2 flex flex-wrap gap-3">
          <Button type="submit" variant="primary" disabled={busy}>{busy ? "Menyimpan…" : "Simpan"}</Button>
          <Button onClick={onClose}>Batal</Button>
        </div>
      </form>
    </Modal>
  );
}

type Decided = {
  key: string; account: string; label: string; holding: boolean; why: string; extra?: string;
  decidedAt?: string; evidence?: EvidenceRecord; proposal?: ReviewItem["proposal"];
};

function decidedRows({ reviews, evidence }: Data): Decided[] {
  const open = reviews.filter(r => r.status === "OPEN");
  const resolved = reviews
    .filter(r => r.status === "APPROVED" || r.status === "REJECTED")
    .sort((a, b) => String(b.resolved_at ?? "").localeCompare(String(a.resolved_at ?? "")));
  const rows: Decided[] = evidence
    .filter(e => e.status === "STRONG_EVIDENCE" || e.status === "REJECTED" || !open.some(r => r.evidence_id === e.id))
    .map(e => {
      const wanted = e.status === "REJECTED" ? "REJECTED" : "APPROVED";
      const last = resolved.find(r => r.account_number === e.account_number);
      const review = last?.status === wanted ? last : undefined;
      const summary = e.extracted_summary ?? "Ringkasan belum ditulis.";
      const why = (e.status === "REJECTED" && review?.reviewer_notes) || summary;
      return {
        key: e.id,
        account: e.account_number,
        label: holdLabel(e),
        holding: isHolding(e),
        why,
        extra: why === summary ? undefined : summary,
        decidedAt: review?.resolved_at as string | undefined,
        evidence: e,
        proposal: last?.proposal,
      };
    });
  for (const r of resolved) {
    if (evidence.some(e => e.account_number === r.account_number) || rows.some(x => x.account === r.account_number)) continue;
    rows.push({
      key: r.id,
      account: r.account_number,
      label: r.status === "APPROVED" ? "Bukti dihapus, tidak ditahan" : "Tidak ditahan",
      holding: false,
      why: r.reviewer_notes ?? "",
      decidedAt: r.resolved_at as string | undefined,
      proposal: r.proposal,
    });
  }
  return rows;
}

export default function ReviewerConsoleTab({ target, rechecking, onRechecking, onChanged, notify, refreshKey }: {
  target: CaseTarget | null;
  rechecking: string | null;
  onRechecking: (id: string | null) => void;
  onChanged: () => Promise<void>;
  notify: Notify;
  refreshKey: number;
}) {
  const [data, setData] = useState<Data | null>(null);
  const [loadError, setLoadError] = useState(false);
  const [view, setView] = useState<"open" | "decided">(target && !target.reviewId ? "decided" : "open");
  const [selected, setSelected] = useState<string | null>(target?.reviewId ?? null);
  const [action, setAction] = useState<Action | null>(null);
  const [editing, setEditing] = useState<EvidenceRecord | null>(null);
  const [deleting, setDeleting] = useState<EvidenceRecord | null>(null);
  const [busy, setBusy] = useState(false);
  const pendingTarget = useRef(target);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const actionsRef = useRef<HTMLDivElement>(null);

  const load = useCallback(async () => {
    try {
      const [r, e, s] = await Promise.all([api.getReviews({}), api.getEvidence({}), api.getSyntheticSources()]);
      const wanted = pendingTarget.current;
      if (wanted?.reviewId && !r.items.some(i => i.id === wanted.reviewId && i.status === "OPEN")) setView("decided");
      setData({ reviews: r.items, evidence: e.items, targets: s.targets });
      setLoadError(false);
    } catch {
      setLoadError(true);
    }
  }, []);
  useEffect(() => { load(); }, [load, refreshKey]);

  const waiting = (data?.reviews ?? []).filter(r => r.status === "OPEN");
  const decided = data ? decidedRows(data) : [];
  const current = waiting.find(r => r.id === selected) ?? waiting[0] ?? null;
  const nameOf = (account: string, proposal?: ReviewItem["proposal"]) => destinationName(account, data?.targets ?? [], proposal);

  useEffect(() => {
    if (!data || !pendingTarget.current) return;
    const wanted = pendingTarget.current;
    pendingTarget.current = null;
    if (wanted.reviewId && waiting.some(r => r.id === wanted.reviewId)) {
      setView("open"); setSelected(wanted.reviewId);
    } else {
      setView("decided");
    }
  }, [data, waiting]);

  function pick(id: string) {
    setSelected(id);
    setAction(null);
    headingRef.current?.focus({ preventScroll: true });
  }

  function closeForm() {
    const prev = action;
    setAction(null);
    setTimeout(() => actionsRef.current?.querySelector<HTMLElement>(`[data-action="${prev}"]`)?.focus(), 0);
  }

  async function decide(review: ReviewItem, note: string, days: number) {
    if (!action) return;
    const name = nameOf(review.account_number, review.proposal);
    if (action === "REQUEST_RECHECK") {
      onRechecking(review.id);
      setAction(null);
      try {
        await api.resolveReview(review.id, { action: "REQUEST_RECHECK", reviewer_notes: note, expires_days: days });
        notify(`Cek ulang ${name} selesai.`);
      } catch (e) {
        notify(errMsg(e, `Cek ulang ${name} gagal. Coba lagi.`), false);
      } finally {
        onRechecking(null);
        await load();
        await onChanged();
      }
      return;
    }
    try {
      await api.resolveReview(review.id, { action, reviewer_notes: note, expires_days: days });
      notify(action === "APPROVE_STRONG" ? `${name} akan ditahan selama ${days} hari.` : `${name} tidak ditahan.`);
      setAction(null);
      await load();
      await onChanged();
    } catch (e) {
      notify(errMsg(e, "Keputusan gagal disimpan. Coba lagi."), false);
    }
  }

  async function remove() {
    if (!deleting) return;
    setBusy(true);
    try {
      await api.deleteEvidence(deleting.id);
      notify("Bukti dihapus.");
      setDeleting(null);
      await load();
      await onChanged();
    } catch (e) {
      notify(errMsg(e, "Bukti gagal dihapus. Coba lagi."), false);
    } finally {
      setBusy(false);
    }
  }

  if (loadError) {
    return (
      <Panel>
        <EmptyState title="Daftar keputusan belum bisa dimuat" action={<Button size="sm" variant="primary" onClick={load}>Muat ulang</Button>}>
          Periksa sambungan ke server backend.
        </EmptyState>
      </Panel>
    );
  }
  if (!data) {
    return <p className="text-[14px] text-ink-2">Memuat daftar keputusan…</p>;
  }

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Segmented
          label="Tampilan keputusan"
          value={view}
          onChange={v => { setView(v); setAction(null); }}
          options={[
            { value: "open", label: `Menunggu (${waiting.length})` },
            { value: "decided", label: `Sudah diputuskan (${decided.length})` },
          ]}
        />
      </div>

      {view === "decided" ? (
        <Panel>
          {decided.length === 0 ? (
            <EmptyState title="Belum ada yang diputuskan">Tujuan yang sudah ditinjau akan muncul di sini.</EmptyState>
          ) : (
            <ul className="-my-3 divide-y divide-line-subtle">
              {decided.map(row => (
                <li key={row.key} className="flex flex-wrap items-start justify-between gap-4 py-4">
                  <div className="min-w-0 flex-1 basis-64">
                    <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
                      <span className="font-bold text-ink">{nameOf(row.account, row.proposal)}</span>
                      <span className="font-mono text-[12.5px] text-ink-3">{row.account}</span>
                      <Status tone={row.holding ? "bad" : "neutral"}>{row.label}</Status>
                    </div>
                    {row.why && <p className="mt-1.5 max-w-[68ch] break-words text-[13.5px] text-ink">{row.why}</p>}
                    {row.extra && <p className="mt-1 max-w-[68ch] break-words text-[12.5px] text-ink-2">{row.extra}</p>}
                    {row.decidedAt && <p className="mt-1 text-[12px] text-ink-3">Diputuskan {formatDate(row.decidedAt)}</p>}
                  </div>
                  {row.evidence && (
                    <div className="flex flex-none gap-2">
                      <Button size="sm" variant="soft" onClick={() => setEditing(row.evidence!)}>Koreksi</Button>
                      <Button size="sm" variant="danger" onClick={() => setDeleting(row.evidence!)}>Hapus</Button>
                    </div>
                  )}
                </li>
              ))}
            </ul>
          )}
        </Panel>
      ) : waiting.length === 0 || !current ? (
        <Panel>
          <EmptyState title="Tidak ada yang perlu diputuskan">
            Semua usulan AI dan permintaan tinjauan sudah ditangani.
          </EmptyState>
        </Panel>
      ) : (
        <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-5 lg:grid-cols-[300px_minmax(0,1fr)]">
          {/* Daftar kiri: pola master-detail */}
          <ul aria-label="Daftar kasus menunggu" className="grid gap-2">
            {waiting.map(r => {
              const on = r.id === current.id;
              return (
                <li key={r.id}>
                  <button
                    type="button"
                    aria-current={on ? "true" : undefined}
                    onClick={() => pick(r.id)}
                    className={cn(
                      "w-full rounded-xl border px-4 py-3 text-start transition-[border-color,background-color] duration-150",
                      on
                        ? "border-ink bg-surface"
                        : "border-line bg-surface-tint hover:border-ink/50 hover:bg-surface",
                    )}
                  >
                    <span className="block break-words font-bold text-ink">{nameOf(r.account_number, r.proposal)}</span>
                    <span className="mt-0.5 block font-mono text-[12px] text-ink-3">{r.account_number}</span>
                    <span className="mt-1 block text-[13px] text-ink-2">
                      {rechecking === r.id ? "Sedang dicek ulang…" : caseReason(r)}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>

          {/* Detail kanan: bukti + tombol Tahan / Jangan tahan / Cek ulang */}
          <CaseDetail key={current.id} review={current} name={nameOf(current.account_number, current.proposal)} headingRef={headingRef}>
            {rechecking === current.id ? (
              <p role="status" className="mt-5 border-t border-line-subtle pt-4 font-semibold text-ink">AI sedang menyelidiki ulang…</p>
            ) : action ? (
              <DecisionForm
                key={action}
                action={action}
                name={nameOf(current.account_number, current.proposal)}
                isDispute={current.reason_type === "USER_DISPUTE"}
                onSave={(note, days) => decide(current, note, days)}
                onCancel={closeForm}
              />
            ) : (
              <div ref={actionsRef} className="mt-6 flex flex-wrap items-center gap-3 border-t border-line-subtle pt-5">
                <Button data-action="APPROVE_STRONG" variant="primary" size="lg" onClick={() => setAction("APPROVE_STRONG")}>Tahan</Button>
                <Button data-action="REJECT" variant="danger" size="lg" onClick={() => setAction("REJECT")}>Jangan tahan</Button>
                <Button data-action="REQUEST_RECHECK" variant="link" className="ms-2" disabled={!!rechecking} onClick={() => setAction("REQUEST_RECHECK")}>Cek ulang</Button>
              </div>
            )}
          </CaseDetail>
        </div>
      )}

      {editing && (
        <EditDialog
          evidence={editing}
          name={nameOf(editing.account_number)}
          notify={notify}
          onClose={() => setEditing(null)}
          onDone={async () => { await load(); await onChanged(); }}
        />
      )}

      {deleting && (
        <Modal title={`Hapus bukti ${nameOf(deleting.account_number)}?`} sub={deleting.account_number} onClose={() => setDeleting(null)}>
          <p className="text-[13.5px] text-ink-2">Transfer ke tujuan ini tidak akan ditahan lagi. Bukti yang dihapus tidak bisa dikembalikan, tetapi jejak penghapusannya tetap tersimpan di audit log.</p>
          <div className="mt-6 flex flex-wrap gap-3">
            <Button variant="dangerSolid" disabled={busy} onClick={remove}>{busy ? "Menghapus…" : "Hapus"}</Button>
            <Button onClick={() => setDeleting(null)}>Batal</Button>
          </div>
        </Modal>
      )}
    </div>
  );
}

function DisputeNote({ transaction }: { transaction: ReviewItem["transaction"] }) {
  if (!transaction || transaction.status !== "UNDER_REVIEW") {
    return (
      <Note className="mt-4">
        Pengguna sempat meminta peninjauan, tetapi transfernya sudah tidak menunggu. Keputusanmu berlaku untuk transfer berikutnya.
      </Note>
    );
  }
  return (
    <Note tone="hold" className="mt-4">
      <p className="font-semibold text-ink">
        Pengguna meminta {transaction.merchant_name ? "pembayaran" : "transfer"} {formatIDR(transaction.amount)} ini ditinjau. Uangnya belum terkirim.
      </p>
      <ul className="mt-1.5 list-disc space-y-0.5 ps-5 text-ink">
        <li><strong>Tahan:</strong> uang tetap ditahan sampai jedanya habis.</li>
        <li><strong>Jangan tahan:</strong> pengguna boleh langsung mengirim.</li>
      </ul>
    </Note>
  );
}

function CaseDetail({ review, name, headingRef, children }: {
  review: ReviewItem; name: string; headingRef: React.Ref<HTMLHeadingElement>; children: React.ReactNode;
}) {
  const { proposal } = review;
  const recheck = review.reviewer_notes?.match(/\(Cek ulang AI: ([\s\S]*)\)$/)?.[1];
  const showRecheck = recheck && !recheck.endsWith("Menunggu keputusan peninjau.");
  const likely = proposal?.verdict === "LIKELY_DEPOSIT";
  const ev = review.evidence_record;
  const validatedAt = ev?.updated_at ?? ev?.created_at ?? null;
  return (
    <Panel>
      <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1.5">
        <p className="text-[13.5px] font-medium text-ink-2">
          {name === review.account_number ? name : `${name} · `}{name !== review.account_number && <span className="font-mono text-[12.5px]">{review.account_number}</span>}
        </p>
        <Status tone={likely ? "bad" : "neutral"}>{likely ? "Indikasi deposit judi" : "Belum pasti"}</Status>
        <Status tone={review.reason_type === "CONFLICT" ? "wait" : "neutral"}>{REASON_LABEL[review.reason_type]}</Status>
      </div>
      <h2 ref={headingRef} tabIndex={-1} className="mt-1.5 text-[22px] font-bold leading-7 tracking-[-0.02em] text-ink">
        {likely ? "Indikasi berdasarkan kriteria sistem" : "Perlu diperiksa manual"}
      </h2>
      {ev && (
        <dl className="mt-3 grid gap-x-4 gap-y-2 rounded-xl border border-line bg-surface-tint px-3.5 py-2.5 text-[12.5px] sm:grid-cols-3">
          <div>
            <dt className="text-ink-3">Status bukti saat ini</dt>
            <dd className="font-semibold text-ink">{holdLabel(ev)}</dd>
          </div>
          <div>
            <dt className="text-ink-3">Terakhir divalidasi</dt>
            <dd className="font-semibold text-ink">{validatedAt ? formatDateTime(validatedAt) : "Belum tercatat"}</dd>
          </div>
          <div>
            <dt className="text-ink-3">Berlaku sampai</dt>
            <dd className="font-semibold text-ink">{formatDate(ev.expires_at)}</dd>
          </div>
        </dl>
      )}
      {proposal ? (
        <ProposalView proposal={proposal} />
      ) : (
        <p className="mt-2 max-w-[65ch] break-words text-[14.5px] leading-6 text-ink">
          {review.evidence_record?.extracted_summary ?? "AI belum menyelidiki tujuan ini. Kamu bisa memilih Cek ulang."}
        </p>
      )}
      {showRecheck && (
        <p className="mt-3 max-w-[65ch] break-words rounded-md border border-line bg-surface-tint px-3 py-2 text-[13px] text-ink-2">
          Hasil cek ulang: {recheck}
        </p>
      )}
      {review.reason_type === "USER_DISPUTE" && <DisputeNote transaction={review.transaction} />}
      {children}
    </Panel>
  );
}
