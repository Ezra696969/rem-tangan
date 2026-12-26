"use client";
import { useRef, useState } from "react";
import { Eye, EyeOff } from "lucide-react";
import type { EvidenceRecord, MeAccount, Role, Transaction } from "@/lib/types";
import { api, newIdempotencyKey, ApiError } from "@/lib/api";
import { engineLabel, formatDateTime, formatDelay, formatIDR, reviewNews, txState } from "@/lib/format";
import { cn } from "@/lib/utils";
import { Brake } from "./Brake";
import HoldScreen from "./HoldScreen";
import ProtectionPanel from "./ProtectionPanel";
import QrisPay from "./QrisPay";
import { AmountField, Button, EmptyState, Field, Panel, PanelHeader, Segmented, Status, TxTarget, inputCls } from "./ui";

const SCENARIOS = [
  { acct: "8801-0001", label: "Tidak ada bukti", result: "Langsung terkirim" },
  { acct: "8801-0002", label: "Bukti belum pasti", result: "Terkirim, lalu masuk antrean peninjauan" },
  { acct: "8801-0003", label: "Bukti kuat", result: "Ditahan sebentar" },
  { acct: "8801-0004", label: "Bukti kedaluwarsa", result: "Terkirim, disarankan cek ulang" },
];
const BANKS = ["Bank Nusantara Simulasi", "Bank Cakrawala Simulasi", "Bank Sinar Simulasi", "DompetKita Simulasi", "SakuPay Simulasi"];
const HISTORY_PREVIEW = 6;

export default function MobileBankingTab({ me, role, onRefresh, notify }: {
  me: MeAccount | null; role: Role; onRefresh: () => Promise<void>; notify: (m: string, ok?: boolean) => void;
}) {
  const [mode, setMode] = useState<"transfer" | "qris">("transfer");
  const [bank, setBank] = useState(BANKS[0]);
  const [acct, setAcct] = useState("8801-0001");
  const [amount, setAmount] = useState("250000");
  const [note, setNote] = useState("");
  const [errors, setErrors] = useState<{ acct?: string; amount?: string; form?: string }>({});
  const [sending, setSending] = useState(false);
  const [acting, setActing] = useState(false);
  const [showBalance, setShowBalance] = useState(true);
  const [showAll, setShowAll] = useState(false);
  const [open, setOpen] = useState<{ id: string; evidence: EvidenceRecord | null } | null>(null);
  const phoneRef = useRef<HTMLDivElement>(null);
  // Kunci anti kirim ganda: sama selama isi transfernya sama, baru lagi setelah berhasil.
  // Klik kedua yang datang sebelum tombolnya sempat mati diabaikan.
  const busy = useRef(false);
  const attempt = useRef<{ content: string; key: string } | null>(null);

  const txs = me?.transactions ?? [];
  const pending = txs.filter(t => t.status === "HELD" || t.status === "UNDER_REVIEW");
  const heldTx = open && txs.find(t => t.id === open.id && t.status === "HELD");
  const protection = me?.protection;
  const balance = !me ? "Belum dimuat" : showBalance ? formatIDR(me.account.balance) : "Rp ••••••";

  function submitTransfer(e: React.FormEvent) {
    e.preventDefault();
    const target = acct.trim();
    const value = Number(amount);
    const problems = {
      acct: target ? undefined : "Isi nomor rekening tujuan.",
      amount: value > 0 ? undefined : "Isi nominal lebih dari Rp 0.",
    };
    setErrors(problems);
    if (problems.acct || problems.amount) {
      (e.currentTarget as HTMLFormElement).querySelector<HTMLElement>(`[name="${problems.acct ? "tujuan" : "nominal"}"]`)?.focus();
      return;
    }
    send(bank, target, value, note);
  }

  /** Satu jalur kirim untuk transfer dan QRIS. */
  async function send(bank: string, target: string, value: number, note: string) {
    if (busy.current) return;
    busy.current = true;
    setErrors({});
    notify("");
    const content = JSON.stringify([bank, target, value, note]);
    if (attempt.current?.content !== content) attempt.current = { content, key: newIdempotencyKey() };
    setSending(true);
    try {
      const res = await api.createTransfer({ target_bank_name: bank, target_account_number: target, amount: value, note: note || null, idempotency_key: attempt.current.key }, role);
      attempt.current = null;
      await onRefresh();
      if (res.transaction.status === "HELD") setOpen({ id: res.transaction.id, evidence: res.matched_evidence });
      else notify(res.message || "Uang sudah terkirim.");
    } catch (err) { setErrors({ form: err instanceof ApiError ? err.message : "Uang gagal dikirim. Coba lagi." }); }
    finally { busy.current = false; setSending(false); }
  }

  async function openHeld(tx: Transaction) {
    let evidence: EvidenceRecord | null = null;
    try { evidence = (await api.getEvidence({ account_number: tx.target_account_number }, role)).items.find(ev => ev.id === tx.matched_evidence_id) ?? null; } catch { /* layar tetap berguna tanpa ringkasan bukti */ }
    setOpen({ id: tx.id, evidence });
  }

  async function act(work: () => Promise<unknown>, success: string) {
    if (busy.current) return;
    busy.current = true;
    setActing(true);
    try { await work(); setOpen(null); notify(success); }
    catch (e) { notify(e instanceof ApiError ? e.message : "Gagal diproses. Coba lagi.", false); }
    // Dimuat ulang juga saat gagal: mungkin statusnya sudah berubah di layar lain.
    finally { await onRefresh(); busy.current = false; setActing(false); }
  }
  const cancel = (id: string) => act(() => api.cancelTransfer(id, role), "Dibatalkan. Saldomu tidak berkurang.");
  const resume = (id: string) => act(() => api.resumeTransfer(id, role), "Uang sudah terkirim sesuai keputusanmu.");
  const askReview = (id: string) => act(() => api.requestReview(id, "Pengguna merasa penahanan ini keliru dan meminta peninjauan.", role), "Permintaan peninjauan terkirim. Uangmu tetap belum berpindah.");
  const refill = () => act(() => api.resetBalance(false, role), "Saldo demo kembali ke Rp 5.000.000.");

  function pickScenario(target: string) {
    setMode("transfer"); setAcct(target); setErrors({}); setOpen(null);
    phoneRef.current?.scrollIntoView({ block: "nearest" });
  }

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-6 lg:grid-cols-[376px_minmax(0,1fr)] xl:gap-10">
      <div ref={phoneRef} className="mx-auto w-full max-w-[376px] scroll-mt-24 lg:sticky lg:top-24">
        <div className="rounded-[32px] border border-line bg-surface p-2 shadow-[0_8px_24px_rgb(0_0_0/0.06)]">
          <div className="flex min-h-[640px] flex-col overflow-hidden rounded-[24px]">
            {heldTx ? (
              <HoldScreen key={heldTx.id} tx={heldTx} evidence={open.evidence} acting={acting} onResume={() => resume(heldTx.id)} onCancel={() => cancel(heldTx.id)} onReview={() => askReview(heldTx.id)} onBack={() => setOpen(null)} />
            ) : (
              <>
                <div className="on-console relative overflow-hidden bg-console px-5 pb-5 pt-5 text-console-ink">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="truncate font-medium">{me?.user.name ?? "Pengguna demo"}</p>
                      <p className="truncate text-[13px] text-console-ink-2">{me ? me.account.account_number : "Akun fiktif"}</p>
                    </div>
                    <button type="button" onClick={() => setShowBalance(v => !v)} aria-label={showBalance ? "Sembunyikan saldo" : "Tampilkan saldo"} className="-me-2 -mt-1 grid h-10 w-10 flex-none place-items-center rounded-lg text-console-ink-2 transition-colors hover:bg-console-2 hover:text-console-ink">
                      {showBalance ? <Eye className="h-[18px] w-[18px]" /> : <EyeOff className="h-[18px] w-[18px]" />}
                    </button>
                  </div>
                  <p className="mt-6 text-[13px] text-console-ink-2">Saldo fiktif</p>
                  <p className="mt-1 break-words text-[28px] font-medium leading-8 tracking-[-0.01em]">{balance}</p>
                  <div className="mt-4 flex items-end justify-between gap-4">
                    <p className="flex-none pb-1 text-[13px] text-console-ink-2">
                      {protection?.is_enabled ? <>Rem siap<br />Jeda {formatDelay(protection.delay_seconds)}</> : <>Rem mati<br />Transfer tidak ditahan</>}
                    </p>
                    <Brake pulled={false} className="-mb-5 -mt-10 w-[172px] min-w-0" />
                  </div>
                </div>

                <div className="bg-surface px-5 pt-5">
                  <Segmented label="Cara mengirim uang" value={mode} onChange={m => { setMode(m); setErrors({}); }} className="flex" options={[{ value: "transfer", label: "Transfer" }, { value: "qris", label: "Bayar QRIS" }]} />
                </div>
                {mode === "qris" ? <QrisPay role={role} sending={sending} disabled={!me} error={errors.form} onEdit={() => setErrors({})} onPay={(id, value, text) => send("QRIS", id, value, text)} /> : (
                <form onSubmit={submitTransfer} noValidate className="flex flex-1 flex-col gap-4 bg-surface px-5 pb-5 pt-4">
                  <Field label="Bank atau e-wallet">
                    {f => <select {...f} name="bank" className={inputCls} value={bank} onChange={e => setBank(e.target.value)}>{BANKS.map(b => <option key={b}>{b}</option>)}</select>}
                  </Field>
                  <Field label="Nomor rekening" error={errors.acct}>
                    {f => <input {...f} name="tujuan" autoComplete="off" spellCheck={false} placeholder="8801-0001" className={cn(inputCls, "font-mono")} value={acct} onChange={e => { setAcct(e.target.value); setErrors({}); }} />}
                  </Field>
                  <AmountField value={amount} error={errors.amount} placeholder="250.000" onChange={v => { setAmount(v); setErrors({}); }} />
                  <Field label="Catatan (opsional)">
                    {f => <input {...f} name="catatan" autoComplete="off" placeholder="Bayar makan siang" maxLength={140} className={inputCls} value={note} onChange={e => setNote(e.target.value)} />}
                  </Field>
                  <div className="mt-auto pt-2">
                    {errors.form && <p role="alert" className="mb-3 text-[13px] text-bad">{errors.form}</p>}
                    <Button type="submit" variant="primary" size="lg" disabled={sending || !me} className="w-full">{sending ? "Mengirim…" : "Kirim"}</Button>
                  </div>
                </form>
                )}
              </>
            )}
          </div>
        </div>
      </div>

      <div className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-6">
        <Panel>
          <PanelHeader title="Coba empat tujuan ini" sub="Pilih satu, lalu tekan Kirim di ponsel" action={<Button size="sm" variant="quiet" disabled={acting} onClick={refill}>Isi ulang saldo</Button>} />
          <ul className="-mx-3 grid gap-1">
            {SCENARIOS.map(s => {
              const active = mode === "transfer" && acct === s.acct;
              return (
                <li key={s.acct}>
                  <button type="button" aria-pressed={active} onClick={() => pickScenario(s.acct)}
                    className={cn("grid w-full grid-cols-[88px_minmax(0,1fr)] items-baseline gap-x-3 rounded-[10px] px-3 py-2.5 text-start transition-colors hover:bg-raised sm:grid-cols-[88px_160px_minmax(0,1fr)]", active && "bg-raised")}>
                    <span className="font-mono text-[13px]">{s.acct}</span>
                    <span className="font-medium">{s.label}</span>
                    <span className="col-start-2 text-ink-2 sm:col-start-3">{s.result}</span>
                  </button>
                </li>
              );
            })}
          </ul>
        </Panel>

        {pending.length > 0 && (
          <Panel>
            <PanelHeader title="Menunggu keputusanmu" sub="Uangnya belum berpindah" />
            <ul className="-my-3 divide-y divide-line">
              {pending.map(t => (
                <li key={t.id} className="flex flex-wrap items-center gap-x-4 gap-y-3 py-3">
                  <div className="min-w-0 flex-1 basis-52">
                    <p className="break-words font-medium">{formatIDR(t.amount)} ke <TxTarget tx={t} /></p>
                    <p className="mt-0.5 flex flex-wrap gap-x-3 text-[13px] text-ink-3"><Status tone={txState(t).tone}>{txState(t).label}</Status>{formatDateTime(t.created_at)}</p>
                    {reviewNews(t) && <p className="mt-1 max-w-[60ch] break-words text-[13px] text-ink-2">{reviewNews(t)}</p>}
                  </div>
                  <div className="flex gap-2">
                    {t.status === "HELD" && <Button size="sm" onClick={() => openHeld(t)}>Lihat</Button>}
                    <Button size="sm" disabled={acting} onClick={() => cancel(t.id)}>Batalkan</Button>
                  </div>
                </li>
              ))}
            </ul>
          </Panel>
        )}

        <ProtectionPanel protection={protection} role={role} onSaved={onRefresh} notify={notify} />

        <Panel>
          <PanelHeader title="Riwayat" />
          {txs.length === 0 ? <EmptyState title="Belum ada transaksi">Transfer dan pembayaran QRIS dari ponsel muncul di sini.</EmptyState> : (
            <>
              <ul className="-my-3 divide-y divide-line">
                {(showAll ? txs : txs.slice(0, HISTORY_PREVIEW)).map(t => (
                  <li key={t.id} className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-4 py-3">
                    <span className="min-w-0 truncate"><TxTarget tx={t} /></span>
                    <span className="text-end font-medium">{formatIDR(t.amount)}</span>
                    <span className="break-words text-[13px] text-ink-3">{engineLabel[t.engine_decision]}, {formatDateTime(t.created_at)}{t.note && <span className="block text-ink-2">{t.note}</span>}</span>
                    <Status tone={txState(t).tone} className="justify-self-end">{txState(t).label}</Status>
                  </li>
                ))}
              </ul>
              {txs.length > HISTORY_PREVIEW && <Button size="sm" className="mt-6" onClick={() => setShowAll(v => !v)}>{showAll ? "Tampilkan lebih sedikit" : `Tampilkan semua (${txs.length})`}</Button>}
            </>
          )}
        </Panel>
      </div>
    </div>
  );
}
