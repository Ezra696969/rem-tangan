"use client";
import { useEffect, useRef, useState } from "react";
import { ArrowUpRight, Check, Clock, Eye, EyeOff, HelpCircle, QrCode, ShieldAlert, ShieldCheck, ShieldOff, X } from "lucide-react";
import type { EvidenceRecord, MeAccount, Transaction } from "@/lib/types";
import { api, newIdempotencyKey, ApiError } from "@/lib/api";
import { engineLabel, formatDateTime, formatDelay, formatIDR, reviewNews, txState, type Tone } from "@/lib/format";
import { cn } from "@/lib/utils";
import { Brake } from "./Brake";
import HoldScreen from "./HoldScreen";
import ProtectionPanel from "./ProtectionPanel";
import QrisPay from "./QrisPay";
import type { CustomerSection } from "./Sidebar";
import { AmountField, BreakdownBar, Button, EmptyState, Field, IconTile, Panel, PanelHeader, Segmented, Status, TxTarget, inputCls } from "./ui";

const SCENARIOS: { acct: string; label: string; result: string; tone: Tone; icon: typeof ShieldCheck }[] = [
  { acct: "8801-0001", label: "Tidak ada bukti", result: "Langsung terkirim", tone: "neutral", icon: ShieldCheck },
  { acct: "8801-0002", label: "Bukti belum pasti", result: "Terkirim, lalu diperiksa peninjau", tone: "wait", icon: HelpCircle },
  { acct: "8801-0003", label: "Bukti kuat", result: "Ditahan sebentar (HELD)", tone: "hold", icon: ShieldAlert },
  { acct: "8801-0004", label: "Bukti kedaluwarsa", result: "Terkirim, saran cek ulang", tone: "info", icon: Clock },
];
const BANKS = ["Bank Nusantara Simulasi", "Bank Cakrawala Simulasi", "Bank Sinar Simulasi", "DompetKita Simulasi", "SakuPay Simulasi"];
const HISTORY_PREVIEW = 6;

export default function MobileBankingTab({ me, section, onSection, onRefresh, notify }: {
  me: MeAccount | null;
  section: CustomerSection;
  onSection: (s: CustomerSection) => void;
  onRefresh: () => Promise<void>;
  notify: (m: string, ok?: boolean) => void;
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
  const [demoMode, setDemoMode] = useState(false);
  const [open, setOpen] = useState<{ id: string; evidence: EvidenceRecord | null } | null>(null);
  const busy = useRef(false);
  const attempt = useRef<{ content: string; key: string } | null>(null);

  const txs = me?.transactions ?? [];
  const pending = txs.filter(t => t.status === "HELD" || t.status === "UNDER_REVIEW");
  const completedCount = txs.filter(t => t.status === "COMPLETED").length;
  const cancelledCount = txs.filter(t => t.status === "CANCELLED").length;
  const heldTx = open && txs.find(t => t.id === open.id && t.status === "HELD");
  const protection = me?.protection;
  const balance = !me ? "Belum dimuat" : showBalance ? formatIDR(me.account.balance) : "Rp ••••••";
  const firstName = me?.user.name.split(" ")[0] ?? "Nasabah";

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

  async function send(bank: string, target: string, value: number, note: string) {
    if (busy.current) return;
    busy.current = true;
    setErrors({});
    notify("");
    const content = JSON.stringify([bank, target, value, note]);
    if (attempt.current?.content !== content) attempt.current = { content, key: newIdempotencyKey() };
    setSending(true);
    try {
      const res = await api.createTransfer({ target_bank_name: bank, target_account_number: target, amount: value, note: note || null, idempotency_key: attempt.current.key });
      attempt.current = null;
      await onRefresh();
      if (res.transaction.status === "HELD") setOpen({ id: res.transaction.id, evidence: res.matched_evidence });
      else notify(res.message || "Uang sudah terkirim.");
    } catch (err) {
      setErrors({ form: err instanceof ApiError ? err.message : "Uang gagal dikirim. Coba lagi." });
    } finally {
      busy.current = false;
      setSending(false);
    }
  }

  async function openHeld(tx: Transaction) {
    let evidence: EvidenceRecord | null = null;
    try {
      evidence = (await api.getEvidence({ account_number: tx.target_account_number })).items.find(ev => ev.id === tx.matched_evidence_id) ?? null;
    } catch { /* drawer tetap berguna tanpa ringkasan bukti */ }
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

  const cancel = (id: string) => act(() => api.cancelTransfer(id), "Dibatalkan. Saldomu tidak berkurang.");
  const resume = (id: string) => act(() => api.resumeTransfer(id), "Uang sudah terkirim sesuai keputusanmu.");
  const askReview = (id: string) => act(() => api.requestReview(id, "Pengguna merasa penahanan ini keliru dan meminta peninjauan."), "Permintaan peninjauan terkirim. Uangmu tetap belum berpindah.");
  const refill = () => act(() => api.resetBalance(false), "Saldo demo kembali ke awal.");

  function pickScenario(target: string) {
    setMode("transfer");
    setAcct(target);
    setErrors({});
    setOpen(null);
    onSection("pay");
  }

  function openPayment(next: "transfer" | "qris") {
    setMode(next);
    setErrors({});
    onSection("pay");
  }

  const pendingPanel = pending.length > 0 && (
    <Panel className="border-brake-line bg-brake-soft/55">
      <PanelHeader
        title={pending.length === 1 && pending[0].status === "HELD" ? "Transaksi sedang ditahan" : "Menunggu keputusanmu"}
        sub="Uangmu belum berpindah sama sekali"
        action={<Status tone="hold">{pending.length} aktif</Status>}
      />
      <ul className="-my-2 divide-y divide-brake-line/60">
        {pending.map(t => (
          <li key={t.id} className="flex flex-wrap items-center gap-x-4 gap-y-3 py-3">
            <IconTile tone={t.status === "HELD" ? "hold" : "info"}>
              {t.status === "HELD" ? <ShieldAlert className="h-[18px] w-[18px]" /> : <Clock className="h-[18px] w-[18px]" />}
            </IconTile>
            <div className="min-w-0 flex-1 basis-52">
              <p className="break-words text-[15px] font-bold text-ink">{formatIDR(t.amount)} ke <TxTarget tx={t} /></p>
              <p className="mt-1 flex flex-wrap items-center gap-2 text-[12.5px] text-ink-2">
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
  );

  function historyPanel(full: boolean) {
    return (
      <Panel>
        <PanelHeader
          title={full ? "Riwayat pembayaran" : "Aktivitas terkini"}
          sub={full && txs.length > 0 ? "Ringkasan status dan seluruh transaksi" : undefined}
          action={!full ? (
            <Button variant="link" onClick={() => onSection("activity")}>Lihat semua</Button>
          ) : undefined}
        />
        {txs.length === 0 ? (
          <EmptyState
            title="Belum ada transaksi"
            action={<Button size="sm" variant="primary" onClick={() => { setDemoMode(true); openPayment("transfer"); }}>Coba transfer demo</Button>}
          >
            Transfer dan pembayaran QRIS yang kamu buat akan tampil di sini.
          </EmptyState>
        ) : (
          <>
            {full && (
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
            )}
            <ul className="-my-3 divide-y divide-line-subtle">
              {(full ? (showAll ? txs : txs.slice(0, HISTORY_PREVIEW)) : txs.slice(0, 4)).map(t => {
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
                      {full && t.note && <p className="mt-1 text-[12.5px] text-ink-2">{t.note}</p>}
                    </div>
                  </li>
                );
              })}
            </ul>
            {full && txs.length > HISTORY_PREVIEW && (
              <Button size="sm" variant="soft" className="mt-5 w-full sm:w-auto" onClick={() => setShowAll(v => !v)}>
                {showAll ? "Tampilkan lebih sedikit" : `Tampilkan semua (${txs.length})`}
              </Button>
            )}
          </>
        )}
      </Panel>
    );
  }

  return (
    <div className="min-w-0">
      {/* 1. BERANDA */}
      {section === "home" && (
        <section className="fade-in">
          <div className="mb-5">
            <h2 className="text-[28px] font-bold leading-tight tracking-[-0.025em] text-ink sm:text-[32px]">Halo, {firstName}.</h2>
            <p className="mt-1 text-[14px] text-ink-2">Pantau saldo fiktif, status rem sukarela, dan transaksi terakhirmu.</p>
          </div>

          <div className="grid min-w-0 items-start gap-6 lg:grid-cols-[minmax(0,1.08fr)_minmax(0,0.92fr)]">
            <div className="flex min-w-0 flex-col gap-4">
              {/* Kartu saldo arang dengan latar simulasi tuas rem awal (low-opacity) */}
              <div className="on-console relative overflow-hidden rounded-2xl bg-console px-6 pb-6 pt-5 text-console-ink sm:px-7 sm:pt-6">
                <Brake
                  pulled={pending.some(t => t.status === "HELD")}
                  timeLeft={pending.some(t => t.status === "HELD") ? 0.65 : 0}
                  className={cn(
                    "absolute -bottom-2 -right-3 z-0 w-[230px] transition-opacity duration-300 sm:-right-1 sm:w-[270px]",
                    pending.some(t => t.status === "HELD") ? "opacity-55" : "opacity-35",
                  )}
                />
                <div className="relative z-10 flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-[13px] font-medium text-console-ink-2">Saldo fiktif tersedia</p>
                    <p className="mt-1 break-words text-[34px] font-bold leading-10 tracking-[-0.025em] sm:text-[40px]">{balance}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowBalance(v => !v)}
                    aria-label={showBalance ? "Sembunyikan saldo" : "Tampilkan saldo"}
                    className="-me-2 -mt-1 grid h-10 w-10 flex-none place-items-center rounded-xl text-console-ink-2 transition-colors hover:bg-console-2/80 hover:text-console-ink"
                  >
                    {showBalance ? <Eye className="h-[18px] w-[18px]" /> : <EyeOff className="h-[18px] w-[18px]" />}
                  </button>
                </div>

                <div className="relative z-10 mt-7 flex flex-wrap items-center justify-between gap-3">
                  <span className={cn(
                    "inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg border px-2.5 py-1 text-[12.5px] font-semibold",
                    protection?.is_enabled
                      ? "border-console-line bg-console-2/90 text-console-ink"
                      : "border-console-line/60 bg-console-2/50 text-console-ink-2",
                  )}>
                    {protection?.is_enabled ? <ShieldCheck className="h-3.5 w-3.5" /> : <ShieldOff className="h-3.5 w-3.5" />}
                    {protection?.is_enabled ? `Rem siap · ${formatDelay(protection.delay_seconds)}` : "Rem nonaktif"}
                  </span>
                  <p className="font-mono text-[12.5px] text-console-ink-2">
                    {me ? me.account.account_number : "Akun fiktif"}
                  </p>
                </div>
              </div>

              {/* 2 aksi utama */}
              <div className="grid grid-cols-2 gap-3">
                <Button variant="primary" size="lg" className="h-14 w-full" onClick={() => openPayment("transfer")}>
                  <ArrowUpRight className="h-[18px] w-[18px]" />
                  Transfer
                </Button>
                <Button variant="secondary" size="lg" className="h-14 w-full" onClick={() => openPayment("qris")}>
                  <QrCode className="h-[18px] w-[18px]" />
                  Bayar QRIS
                </Button>
              </div>

              {/* Ringkasan perlindungan */}
              <button
                type="button"
                onClick={() => onSection("protection")}
                className="flex w-full items-center gap-3.5 rounded-2xl border border-line bg-surface p-4 text-start transition-colors hover:border-ink hover:bg-surface-tint"
              >
                <IconTile tone={protection?.is_enabled ? "ok" : "neutral"} className="h-10 w-10">
                  {protection?.is_enabled ? <ShieldCheck className="h-5 w-5" /> : <ShieldOff className="h-5 w-5" />}
                </IconTile>
                <span className="min-w-0 flex-1">
                  <span className="block text-[14.5px] font-bold text-ink">
                    {!protection ? "Pengaturan perlindungan" : protection.is_enabled ? "Perlindungan aktif" : "Perlindungan nonaktif"}
                  </span>
                  <span className="block text-[13px] text-ink-2">
                    {protection?.is_enabled
                      ? `Jeda ${formatDelay(protection.delay_seconds)} kalau tujuan punya bukti kuat.`
                      : "Nyalakan kapan saja sesuai pilihanmu."}
                  </span>
                </span>
                <span className="flex-none text-[13px] font-semibold text-ink-2">Atur</span>
              </button>
            </div>

            <div className="grid min-w-0 gap-5">
              {pendingPanel}
              {historyPanel(false)}
            </div>
          </div>
        </section>
      )}

      {/* 2. PEMBAYARAN (tetap terpasang agar isi form tidak hilang saat berpindah menu) */}
      <section hidden={section !== "pay"} className={cn("mx-auto transition-[max-width] duration-200", demoMode ? "max-w-[960px]" : "max-w-[560px]")}>
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <p className="text-[13.5px] text-ink-2">
            {demoMode ? "Mode demo aktif — pilih skenario rekening sintetis di samping." : "Mode nasabah — tampilan transfer dan QRIS standar."}
          </p>
          <button
            type="button"
            role="switch"
            aria-checked={demoMode}
            onClick={() => setDemoMode(v => !v)}
            className={cn(
              "inline-flex min-h-9 items-center gap-2 rounded-full border px-3 py-1 text-[13px] font-semibold transition-colors",
              demoMode ? "border-ink bg-ink text-page" : "border-line bg-surface text-ink-2 hover:border-ink/60 hover:text-ink",
            )}
          >
            <span
              aria-hidden="true"
              className={cn(
                "h-2 w-2 rounded-full transition-colors",
                demoMode ? "bg-[#f5a80c]" : "bg-control",
              )}
            />
            Mode demo
          </button>
        </div>

        <div className={cn("grid min-w-0 items-start gap-6", demoMode && "lg:grid-cols-[minmax(0,1.12fr)_minmax(0,0.88fr)]")}>
          <Panel className="min-w-0">
            <div className="mb-5 flex flex-wrap items-center justify-between gap-3 border-b border-line-subtle pb-4">
              <div>
                <p className="text-[12.5px] font-medium text-ink-3">Sumber dana</p>
                <p className="text-[15px] font-bold text-ink">
                  Rekening utama · <span className="font-mono font-medium text-ink-2">{me?.account.account_number ?? "Akun fiktif"}</span>
                </p>
              </div>
              <p className="text-[16px] font-bold text-ink">{balance}</p>
            </div>

            <Segmented
              label="Cara mengirim uang"
              value={mode}
              onChange={m => { setMode(m); setErrors({}); }}
              className="mb-5 flex"
              options={[{ value: "transfer", label: "Transfer bank" }, { value: "qris", label: "Bayar QRIS" }]}
            />

            {mode === "qris" ? (
              <div className="-mx-5 -mb-5 overflow-hidden rounded-b-2xl sm:-mx-6 sm:-mb-6">
                <QrisPay sending={sending} disabled={!me} error={errors.form} onEdit={() => setErrors({})} onPay={(id, value, text) => send("QRIS", id, value, text)} />
              </div>
            ) : (
              <form onSubmit={submitTransfer} noValidate className="flex flex-col gap-4">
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
                <div className="pt-2">
                  {errors.form && <p role="alert" className="mb-3 rounded-xl border border-bad-line bg-bad-soft px-3 py-2 text-[13px] text-bad">{errors.form}</p>}
                  <Button type="submit" variant="primary" size="lg" disabled={sending || !me} className="w-full">
                    {sending ? "Mengirim…" : "Kirim"}
                  </Button>
                </div>
              </form>
            )}
          </Panel>

          {demoMode && (
            <Panel className="min-w-0">
              <PanelHeader
                title="Coba empat tujuan"
                sub="Skenario sintetis khusus mode demo."
                action={<Button size="sm" variant="soft" disabled={acting} onClick={refill}>Isi ulang saldo</Button>}
              />
              <ul className="grid gap-2.5">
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
                          "flex w-full items-start gap-3 rounded-xl border p-3.5 text-start transition-colors",
                          active ? "border-ink bg-surface-tint" : "border-line bg-surface hover:border-ink/50 hover:bg-surface-tint/60",
                        )}
                      >
                        <IconTile tone={s.tone}><Icon className="h-[18px] w-[18px]" /></IconTile>
                        <span className="min-w-0 flex-1">
                          <span className="flex items-center justify-between gap-2">
                            <span className="text-[14px] font-bold text-ink">{s.label}</span>
                            {active && <Check className="h-4 w-4 flex-none text-ink" />}
                          </span>
                          <span className="mt-0.5 block font-mono text-[12px] text-ink-3">{s.acct}</span>
                          <span className="mt-0.5 block text-[12.5px] text-ink-2">{s.result}</span>
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            </Panel>
          )}
        </div>
      </section>

      {/* 3. AKTIVITAS */}
      {section === "activity" && (
        <section className="mx-auto max-w-[820px] space-y-5 fade-in">
          {pendingPanel}
          {historyPanel(true)}
        </section>
      )}

      {/* 4. PROTEKSI */}
      <section hidden={section !== "protection"} className="mx-auto max-w-[680px]">
        <ProtectionPanel protection={protection} onSaved={onRefresh} notify={notify} />
      </section>

      {/* Drawer layar penahanan (HELD) — memakai tuas rem & timer khas REM TANGAN */}
      {heldTx && (
        <HoldDrawer onClose={() => setOpen(null)}>
          <HoldScreen
            key={heldTx.id}
            tx={heldTx}
            evidence={open.evidence}
            acting={acting}
            onResume={() => resume(heldTx.id)}
            onCancel={() => cancel(heldTx.id)}
            onReview={() => askReview(heldTx.id)}
            onBack={() => setOpen(null)}
          />
        </HoldDrawer>
      )}
    </div>
  );
}

function HoldDrawer({ children, onClose }: { children: React.ReactNode; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current;
    const opener = document.activeElement as HTMLElement | null;
    dialog?.showModal();
    return () => { dialog?.close(); if (opener?.isConnected) opener.focus({ preventScroll: true }); };
  }, []);
  return (
    <dialog
      ref={ref}
      aria-label="Status penahanan transaksi"
      className="hold-drawer on-console"
      onCancel={e => { e.preventDefault(); onClose(); }}
      onMouseDown={e => { if (e.target === ref.current) onClose(); }}
    >
      <div className="flex min-h-full flex-col">
        <header className="flex items-center justify-between gap-3 border-b border-console-line px-5 py-3.5">
          <span className="text-[13.5px] font-semibold text-console-ink">Status penahanan</span>
          <button
            type="button"
            onClick={onClose}
            aria-label="Putuskan nanti"
            className="grid h-9 w-9 place-items-center rounded-lg text-console-ink-2 transition-colors hover:bg-console-2 hover:text-console-ink"
          >
            <X className="h-[18px] w-[18px]" />
          </button>
        </header>
        {children}
      </div>
    </dialog>
  );
}
