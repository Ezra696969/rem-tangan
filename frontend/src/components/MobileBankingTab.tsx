"use client";
import { useRef, useState } from "react";
import { ArrowUpRight, Check, Clock, Eye, EyeOff, HelpCircle, QrCode, ShieldAlert, ShieldCheck, ShieldOff } from "lucide-react";
import type { EvidenceRecord, MeAccount, Role, Transaction } from "@/lib/types";
import { api, newIdempotencyKey, ApiError } from "@/lib/api";
import { engineLabel, formatDateTime, formatDelay, formatIDR, reviewNews, txState, type Tone } from "@/lib/format";
import { cn } from "@/lib/utils";
import { Brake } from "./Brake";
import HoldScreen from "./HoldScreen";
import ProtectionPanel from "./ProtectionPanel";
import QrisPay from "./QrisPay";
import { AmountField, BreakdownBar, Button, EmptyState, Field, IconTile, Panel, PanelHeader, Segmented, StatTile, Status, TxTarget, inputCls } from "./ui";

const SCENARIOS: { acct: string; label: string; result: string; tone: Tone; icon: typeof ShieldCheck }[] = [
  { acct: "8801-0001", label: "Tidak ada bukti", result: "Langsung terkirim", tone: "neutral", icon: ShieldCheck },
  { acct: "8801-0002", label: "Bukti belum pasti", result: "Terkirim, masuk antrean peninjau", tone: "wait", icon: HelpCircle },
  { acct: "8801-0003", label: "Bukti kuat", result: "Ditahan sebentar (HELD)", tone: "hold", icon: ShieldAlert },
  { acct: "8801-0004", label: "Bukti kedaluwarsa", result: "Terkirim, saran cek ulang", tone: "info", icon: Clock },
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
  const busy = useRef(false);
  const attempt = useRef<{ content: string; key: string } | null>(null);

  const txs = me?.transactions ?? [];
  const pending = txs.filter(t => t.status === "HELD" || t.status === "UNDER_REVIEW");
  const completedCount = txs.filter(t => t.status === "COMPLETED").length;
  const cancelledCount = txs.filter(t => t.status === "CANCELLED").length;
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
    <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-6 lg:grid-cols-[380px_minmax(0,1fr)] xl:gap-8">
      {/* Bingkai ponsel simulasi */}
      <div ref={phoneRef} className="mx-auto w-full max-w-[380px] scroll-mt-24 lg:sticky lg:top-24">
        <div className="rounded-[34px] border border-line bg-surface p-2.5 shadow-card-lg">
          <div className="flex min-h-[640px] flex-col overflow-hidden rounded-[26px] border border-line-subtle bg-surface">
            {heldTx ? (
              <HoldScreen key={heldTx.id} tx={heldTx} evidence={open.evidence} acting={acting} onResume={() => resume(heldTx.id)} onCancel={() => cancel(heldTx.id)} onReview={() => askReview(heldTx.id)} onBack={() => setOpen(null)} />
            ) : (
              <>
                <div
                  className="on-console relative overflow-hidden bg-console px-5 pb-5 pt-5 text-console-ink"
                  style={{ backgroundImage: "radial-gradient(circle at 88% 12%, rgb(71 125 255 / 0.34), transparent 55%)" }}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="truncate text-[15px] font-semibold">{me?.user.name ?? "Pengguna demo"}</p>
                      <p className="truncate font-mono text-[12.5px] text-console-ink-2">{me ? me.account.account_number : "Akun fiktif"}</p>
                    </div>
                    <button type="button" onClick={() => setShowBalance(v => !v)} aria-label={showBalance ? "Sembunyikan saldo" : "Tampilkan saldo"} className="-me-2 -mt-1 grid h-10 w-10 flex-none place-items-center rounded-xl text-console-ink-2 transition-colors hover:bg-console-2 hover:text-console-ink">
                      {showBalance ? <Eye className="h-[18px] w-[18px]" /> : <EyeOff className="h-[18px] w-[18px]" />}
                    </button>
                  </div>
                  <p className="mt-6 text-[12.5px] font-medium text-console-ink-2">Saldo fiktif tersedia</p>
                  <p className="mt-1 break-words text-[30px] font-bold leading-9 tracking-[-0.025em]">{balance}</p>
                  <div className="mt-4 flex items-end justify-between gap-4">
                    <span className={cn("inline-flex flex-none items-center gap-1.5 whitespace-nowrap rounded-full border px-2.5 py-1 text-[12px] font-semibold", protection?.is_enabled ? "border-console-line bg-console-2/90 text-console-ink" : "border-console-line/60 bg-console-2/40 text-console-ink-2")}>
                      {protection?.is_enabled ? <ShieldCheck className="h-3.5 w-3.5 text-[#7cc4ff]" /> : <ShieldOff className="h-3.5 w-3.5" />}
                      {protection?.is_enabled ? `Rem siap · ${formatDelay(protection.delay_seconds)}` : "Rem mati"}
                    </span>
                    <Brake pulled={false} className="-mb-5 -mt-10 w-[166px] min-w-0" />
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
                    {errors.form && <p role="alert" className="mb-3 rounded-xl border border-bad-line bg-bad-soft px-3 py-2 text-[13px] text-bad">{errors.form}</p>}
                    <Button type="submit" variant="primary" size="lg" disabled={sending || !me} className="w-full">{sending ? "Mengirim…" : "Kirim"}</Button>
                  </div>
                </form>
                )}
              </>
            )}
          </div>
        </div>
      </div>

      {/* Kolom kanan: ringkasan, skenario, tertahan, perlindungan, riwayat */}
      <div className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-5">
        {/* Ringkasan cepat: satu panel bersih dengan garis pemisah (tanpa nested cards) */}
        <Panel className="overflow-hidden p-0 sm:p-0">
          <div className="grid grid-cols-1 divide-y divide-line-subtle sm:grid-cols-3 sm:divide-x sm:divide-y-0">
            <StatTile
              label="Transaksi terkirim"
              value={completedCount}
              hint={txs.length ? `Dari ${txs.length} transaksi demo` : "Belum ada transaksi"}
              tone="ok"
              icon={<ArrowUpRight className="h-4 w-4" />}
            />
            <StatTile
              label="Menunggu keputusan"
              value={pending.length}
              hint={pending.length ? "Uang belum berpindah" : "Tidak ada yang ditahan"}
              tone={pending.length ? "hold" : "neutral"}
              icon={<ShieldAlert className="h-4 w-4" />}
            />
            <StatTile
              label="Dibatalkan"
              value={cancelledCount}
              hint="Saldo tetap 100% utuh"
              tone="neutral"
              icon={<ShieldCheck className="h-4 w-4" />}
            />
          </div>
        </Panel>

        {/* Kartu skenario ala Scenario Planner referensi */}
        <Panel>
          <PanelHeader title="Coba empat tujuan ini" sub="Pilih satu kartu, lalu tekan Kirim di ponsel" action={<Button size="sm" variant="soft" disabled={acting} onClick={refill}>Isi ulang saldo</Button>} />
          <ul className="grid gap-2.5 sm:grid-cols-2">
            {SCENARIOS.map(s => {
              const active = mode === "transfer" && acct === s.acct;
              const Icon = s.icon;
              return (
                <li key={s.acct}>
                  <button
                    type="button"
                    aria-pressed={active}
                    onClick={() => pickScenario(s.acct)}
                    className={cn(
                      "flex h-full w-full items-start gap-3 rounded-xl border p-3.5 text-start transition-[border-color,background-color,box-shadow] duration-150",
                      active
                        ? "border-accent bg-accent-soft shadow-ctrl"
                        : "border-line bg-surface-tint hover:border-accent-line hover:bg-surface",
                    )}
                  >
                    <IconTile tone={s.tone}><Icon className="h-[18px] w-[18px]" /></IconTile>
                    <span className="min-w-0 flex-1">
                      <span className="flex items-center justify-between gap-2">
                        <span className="font-semibold text-ink">{s.label}</span>
                        <span className={cn("grid h-5 w-5 flex-none place-items-center rounded-full border transition-colors", active ? "border-accent bg-accent text-on-accent" : "border-control/40 bg-surface")}>
                          {active && <Check className="h-3 w-3 stroke-[2.5]" />}
                        </span>
                      </span>
                      <span className="mt-0.5 block font-mono text-[12px] text-ink-3">{s.acct}</span>
                      <span className="mt-1 block text-[12.5px] text-ink-2">{s.result}</span>
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        </Panel>

        {pending.length > 0 && (
          <Panel className="bg-brake-soft/45">
            <PanelHeader title="Menunggu keputusanmu" sub="Uangmu belum berpindah sama sekali" action={<Status tone="hold">{pending.length} aktif</Status>} />
            <ul className="-my-3 divide-y divide-line-subtle">
              {pending.map(t => (
                <li key={t.id} className="flex flex-wrap items-center gap-x-4 gap-y-3 py-3.5">
                  <IconTile tone={t.status === "HELD" ? "hold" : "info"}>
                    {t.status === "HELD" ? <ShieldAlert className="h-[18px] w-[18px]" /> : <Clock className="h-[18px] w-[18px]" />}
                  </IconTile>
                  <div className="min-w-0 flex-1 basis-52">
                    <p className="break-words font-semibold text-ink">{formatIDR(t.amount)} ke <TxTarget tx={t} /></p>
                    <p className="mt-1 flex flex-wrap items-center gap-2 text-[12.5px] text-ink-3">
                      <Status tone={txState(t).tone}>{txState(t).label}</Status>
                      <span>{formatDateTime(t.created_at)}</span>
                    </p>
                    {reviewNews(t) && <p className="mt-1.5 max-w-[60ch] break-words text-[13px] text-ink-2">{reviewNews(t)}</p>}
                  </div>
                  <div className="flex gap-2">
                    {t.status === "HELD" && <Button size="sm" variant="primary" onClick={() => openHeld(t)}>Lihat</Button>}
                    <Button size="sm" disabled={acting} onClick={() => cancel(t.id)}>Batalkan</Button>
                  </div>
                </li>
              ))}
            </ul>
          </Panel>
        )}

        <ProtectionPanel protection={protection} role={role} onSaved={onRefresh} notify={notify} />

        <Panel>
          <PanelHeader title="Riwayat" sub={txs.length > 0 ? "Ringkasan status dan daftar transaksi demo" : undefined} />
          {txs.length === 0 ? <EmptyState title="Belum ada transaksi">Transfer dan pembayaran QRIS dari ponsel muncul di sini.</EmptyState> : (
            <>
              <div className="mb-5 border-b border-line-subtle pb-5">
                <BreakdownBar
                  label="Komposisi status transaksi"
                  segments={[
                    { key: "ok", label: "Terkirim", value: completedCount, barClass: "bg-ok", dotClass: "bg-ok" },
                    { key: "hold", label: "Menunggu", value: pending.length, barClass: "bg-brake", dotClass: "bg-brake" },
                    { key: "cancel", label: "Dibatalkan", value: cancelledCount, barClass: "bg-control", dotClass: "bg-control" },
                  ]}
                />
              </div>
              <ul className="-my-3 divide-y divide-line-subtle">
                {(showAll ? txs : txs.slice(0, HISTORY_PREVIEW)).map(t => {
                  const st = txState(t);
                  const isQris = Boolean(t.merchant_name);
                  return (
                    <li key={t.id} className="flex items-start gap-3 py-3.5">
                      <IconTile tone={st.tone} className="mt-0.5">
                        {t.status === "HELD" ? <ShieldAlert className="h-[17px] w-[17px]" /> : t.status === "UNDER_REVIEW" ? <Clock className="h-[17px] w-[17px]" /> : isQris ? <QrCode className="h-[17px] w-[17px]" /> : <ArrowUpRight className="h-[17px] w-[17px]" />}
                      </IconTile>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-baseline justify-between gap-3">
                          <span className="min-w-0 truncate"><TxTarget tx={t} /></span>
                          <span className="flex-none font-bold text-ink">{formatIDR(t.amount)}</span>
                        </div>
                        <div className="mt-1 flex flex-wrap items-center justify-between gap-2">
                          <span className="break-words text-[12.5px] text-ink-3">
                            {engineLabel[t.engine_decision]} · {formatDateTime(t.created_at)}
                          </span>
                          <Status tone={st.tone}>{st.label}</Status>
                        </div>
                        {t.note && <p className="mt-1 text-[12.5px] text-ink-2">{t.note}</p>}
                      </div>
                    </li>
                  );
                })}
              </ul>
              {txs.length > HISTORY_PREVIEW && (
                <Button size="sm" variant="soft" className="mt-5 w-full sm:w-auto" onClick={() => setShowAll(v => !v)}>
                  {showAll ? "Tampilkan lebih sedikit" : `Tampilkan semua (${txs.length})`}
                </Button>
              )}
            </>
          )}
        </Panel>
      </div>
    </div>
  );
}
