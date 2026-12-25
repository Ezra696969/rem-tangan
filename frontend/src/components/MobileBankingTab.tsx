"use client";
import { useEffect, useMemo, useState } from "react";
import { Shield, ShieldAlert, Send, RotateCcw, Clock, X, Flag, CheckCircle2, Eye, EyeOff, Landmark, TriangleAlert, Info } from "lucide-react";
import type { EvidenceRecord, MeAccount, Role, Transaction } from "@/lib/types";
import { api, newIdempotencyKey, ApiError } from "@/lib/api";
import { formatIDR, formatDateTime, formatCountdown, engineLabel, engineTone, txLabel, txTone, type Tone } from "@/lib/format";
import { Card, CardHeader, DataTableWrap, EmptyState, KpiCard, ListRow, NoteBox, StatusPill, btnGhost, btnPrimary, inputCls, labelCls, modalOverlayCls, modalPanelCls, tdCls, thCls } from "./ui";
import { cn } from "@/lib/utils";

const PRESETS: { acct: string; label: string; desc: string; tone: Tone; pill: string }[] = [
  { acct: "8801-0001", label: "8801-0001 · NORMAL", desc: "Tanpa bukti → langsung selesai", tone: "ok", pill: "Normal" },
  { acct: "8801-0002", label: "8801-0002 · BELUM PASTI", desc: "Bukti belum pasti → antrean review", tone: "warn", pill: "Belum pasti" },
  { acct: "8801-0003", label: "8801-0003 · BUKTI KUAT", desc: "Bukti kuat valid → HELD + countdown", tone: "bad", pill: "Bukti kuat" },
  { acct: "8801-0004", label: "8801-0004 · KEDALUWARSA", desc: "Bukti kedaluwarsa → diabaikan", tone: "neutral", pill: "Kedaluwarsa" },
];
const DELAYS = [
  { s: 15, label: "15 detik (Demo)" }, { s: 300, label: "5 menit" }, { s: 900, label: "15 menit" }, { s: 86400, label: "24 jam" },
];
const BANKS = ["Bank Nusantara Simulasi", "Bank Mandiri Simulasi", "BCA Simulasi", "DANA Simulasi", "OVO Simulasi"];

function useNow(active: boolean) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => { if (!active) return; const i = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(i); }, [active]);
  return now;
}
function fmtDelay(s: number) {
  if (s < 60) return `${s} dtk`;
  if (s < 3600) return `${Math.round(s / 60)} mnt`;
  return `${Math.round(s / 3600)} jam`;
}

export default function MobileBankingTab({ me, role, onRefresh, notify }: {
  me: MeAccount | null; role: Role; onRefresh: () => Promise<void>; notify: (m: string, ok?: boolean) => void;
}) {
  const [enabled, setEnabled] = useState(true);
  const [delay, setDelay] = useState(15);
  const [consentCheck, setConsentCheck] = useState(false);
  const [savingProt, setSavingProt] = useState(false);
  const [bank, setBank] = useState(BANKS[0]);
  const [acct, setAcct] = useState("8801-0001");
  const [amount, setAmount] = useState("250000");
  const [note, setNote] = useState("Pembayaran demo REM TANGAN");
  const [sending, setSending] = useState(false);
  const [held, setHeld] = useState<{ tx: Transaction; evidence: EvidenceRecord | null; message: string } | null>(null);
  const [showBalance, setShowBalance] = useState(true);
  const [idemKey, setIdemKey] = useState(newIdempotencyKey());
  const [acting, setActing] = useState(false);

  useEffect(() => {
    if (me?.protection) { setEnabled(me.protection.is_enabled); setDelay(me.protection.delay_seconds); setConsentCheck(me.protection.consent_accepted); }
  }, [me?.protection]);

  const txs = useMemo(() => me?.transactions ?? [], [me]);
  const heldList = txs.filter(t => t.status === "HELD" || t.status === "UNDER_REVIEW");
  const now = useNow(!!held);
  const prot = me?.protection;
  const balance = me?.account.balance ?? 5000000;

  async function saveProtection() {
    if (enabled && !consentCheck) { notify("Centang persetujuan sukarela terlebih dahulu sebelum mengaktifkan REM TANGAN.", false); return; }
    setSavingProt(true);
    try {
      await api.updateProtection({ is_enabled: enabled, delay_seconds: delay, consent_accepted: enabled ? consentCheck : consentCheck }, role);
      notify(enabled ? "REM TANGAN diaktifkan. Persetujuan sukarela tercatat." : "REM TANGAN dinonaktifkan.");
      await onRefresh();
    } catch (e) { notify(e instanceof ApiError ? e.message : "Gagal menyimpan perlindungan.", false); }
    finally { setSavingProt(false); }
  }

  async function sendTransfer() {
    const amt = parseInt(amount.replace(/\D/g, ""), 10);
    if (!acct.trim()) { notify("Nomor rekening tujuan wajib diisi.", false); return; }
    if (!amt || amt <= 0) { notify("Nominal harus lebih dari 0.", false); return; }
    setSending(true);
    try {
      const res = await api.createTransfer(
        { target_bank_name: bank, target_account_number: acct.trim(), amount: amt, note: note || null, idempotency_key: idemKey }, role);
      notify(res.message || "Transfer diproses.");
      // generate fresh idempotency key per successful submission
      setIdemKey(newIdempotencyKey());
      if (res.transaction.engine_decision === "BUKTI_KUAT" || res.transaction.status === "HELD") {
        setHeld({ tx: res.transaction, evidence: res.matched_evidence, message: res.message });
      }
      await onRefresh();
    } catch (e) { notify(e instanceof ApiError ? e.message : "Transfer gagal.", false); }
    finally { setSending(false); }
  }

  async function cancelHeld(txId: string) {
    setActing(true);
    try { await api.cancelTransfer(txId, role); notify("Transaksi dibatalkan. Saldo tetap 100% utuh."); setHeld(null); await onRefresh(); }
    catch (e) { notify(e instanceof ApiError ? e.message : "Gagal membatalkan.", false); }
    finally { setActing(false); }
  }
  async function requestReview(txId: string) {
    setActing(true);
    try { await api.requestReview(txId, "Salah sasaran / bukan saya — mohon peninjauan reviewer.", role); notify("Pengajuan peninjauan terkirim ke antrean reviewer (USER_DISPUTE). Saldo tetap utuh."); setHeld(null); await onRefresh(); }
    catch (e) { notify(e instanceof ApiError ? e.message : "Gagal mengajukan peninjauan.", false); }
    finally { setActing(false); }
  }

  const remaining = held?.tx.hold_until ? new Date(held.tx.hold_until).getTime() - now : 0;

  return (
    <div className="space-y-5">
      {/* KPI strip — numbers always ink */}
      <div className="grid grid-cols-2 gap-4 xl:grid-cols-4">
        <KpiCard label="Saldo Fiktif" value={showBalance ? formatIDR(balance) : "Rp ••••••••"} meta="Demo · 100% sintetis" meterPercent={(balance / 5000000) * 100} />
        <KpiCard label="Status Proteksi" value={prot?.is_enabled ? "Aktif" : "Nonaktif"} meta={prot?.is_enabled ? `Jeda ${fmtDelay(prot.delay_seconds)} · consent tercatat` : "Nyalakan lewat persetujuan sukarela"} meterPercent={prot?.is_enabled ? 100 : 0} />
        <KpiCard label="Jeda Aktif" value={fmtDelay(delay)} unit="cooling-off" meta={enabled ? "Berlaku untuk transfer BUKTI KUAT" : "Tenang — perlindungan nonaktif"} />
        <KpiCard label="Transaksi Tertahan" value={heldList.length} meta={heldList.length ? "Saldo tetap 100% utuh" : "Belum ada yang ditahan"} meterPercent={heldList.length ? 100 : 0} />
      </div>

      {/* g-21: phone (left) · consent + quick-copy (right) */}
      <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1.65fr)_minmax(0,1fr)]">
        <div>
          <div className="mx-auto w-full max-w-[380px] rounded-[28px] border border-[#d7dce5] bg-white p-2 shadow-[0_1px_2px_rgba(16,24,40,0.04)]">
            <div className="overflow-hidden rounded-[22px] bg-[#f3f5f9]">
              <div className="bg-[#0a66c2] px-5 pb-5 pt-6 text-white">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <span className="flex h-8 w-8 items-center justify-center rounded-full bg-white/20 text-[13px] font-bold">B</span>
                    <div><div className="text-sm font-bold">Budi Santoso</div><div className="text-[11px] text-[#c6dcf5]">1001-9900-01 · Bank Nusantara Simulasi</div></div>
                  </div>
                  <button onClick={() => setShowBalance(v => !v)} className="text-[#c6dcf5] hover:text-white" title="Tampilkan/sembunyikan saldo">{showBalance ? <Eye className="h-4 w-4" /> : <EyeOff className="h-4 w-4" />}</button>
                </div>
                <div className="mt-4 text-[11px] text-[#c6dcf5]">Saldo Fiktif (demo)</div>
                <div className="text-[22px] font-extrabold tracking-[-0.02em]">{showBalance ? formatIDR(balance) : "Rp ••••••••"}</div>
                <div className="mt-2 flex items-center justify-between">
                  <span className="inline-flex h-[24px] items-center gap-1.5 rounded-full bg-white/15 px-2.5 text-[11px] font-bold">
                    {prot?.is_enabled ? <><Shield className="h-3 w-3" /> REM TANGAN AKTIF · jeda {fmtDelay(prot.delay_seconds)}</> : <><ShieldAlert className="h-3 w-3" /> REM TANGAN NONAKTIF</>}
                  </span>
                  <button onClick={async () => { try { await api.resetBalance(false, role); notify("Saldo direset ke Rp 5.000.000."); await onRefresh(); } catch (e) { notify(e instanceof ApiError ? e.message : "Reset gagal", false); } }}
                    className="inline-flex items-center gap-1 rounded-full bg-white px-2.5 py-1 text-[11px] font-bold text-[#0a66c2] hover:bg-[#eaf2fc]"><RotateCcw className="h-3 w-3" /> Reset Saldo</button>
                </div>
              </div>

              <div className="space-y-3 px-4 py-4">
                {held ? (
                  <div className="rounded-[16px] border border-[#e6e9f0] bg-white p-4 shadow-[0_1px_2px_rgba(16,24,40,0.04)]">
                    <div className="flex items-start gap-2">
                      <StatusPill tone="warn">Ditahan — jeda refleksi</StatusPill>
                    </div>
                    <div className="mt-2 font-bold text-[#101828]">Tunggu sebentar — transfer ditahan</div>
                    <p className="mt-1 text-[12.5px] leading-relaxed text-[#5b6476]">Kami menemukan bukti kuat terkait rekening tujuan. Ini <strong className="text-[#101828]">bukan tuduhan</strong> — ini jeda refleksi sukarela. Saldo Anda <strong className="text-[#101828]">tetap 100% utuh</strong> sampai Anda membatalkan atau meminta peninjauan.</p>
                    {held.evidence && <div className="mt-3 rounded-[11px] bg-[#f7f8fb] p-3 text-[11.5px] leading-relaxed text-[#5b6476]"><strong className="text-[#101828]">Bukti:</strong> {held.evidence.extracted_summary ?? "—"}<br />Sumber: {String(held.evidence.source_name ?? held.evidence.source_doc_id ?? "—")} · Berlaku s.d. {formatDateTime(held.evidence.expires_at)}</div>}
                    <div className="mt-3 flex items-center gap-2 rounded-[11px] bg-[#fef3df] px-3 py-2 text-[13px] font-bold text-[#b86e00]"><Clock className="h-4 w-4" /> Sisa jeda: {formatCountdown(remaining)} <span className="text-[10px] font-medium text-[#8790a2]">(berakhir {formatDateTime(held.tx.hold_until)})</span></div>
                    <button disabled={acting} onClick={() => cancelHeld(held.tx.id)} className={cn(btnPrimary, "mt-3 w-full")}>Batalkan Transaksi</button>
                    <button disabled={acting} onClick={() => requestReview(held.tx.id)} className={cn(btnGhost, "mt-2 w-full")}>Ajukan Peninjauan</button>
                  </div>
                ) : (
                  <div className="space-y-2.5">
                    <div><label className={labelCls}>Bank / E-Wallet Tujuan</label>
                      <select className={inputCls} value={bank} onChange={e => setBank(e.target.value)}>{BANKS.map(b => <option key={b}>{b}</option>)}</select></div>
                    <div><label className={labelCls}>Nomor Rekening Tujuan</label>
                      <input className={inputCls} value={acct} onChange={e => setAcct(e.target.value)} placeholder="8801-0001" inputMode="text" /></div>
                    <div className="flex flex-wrap gap-1.5">
                      {PRESETS.map(p => (
                        <button key={p.acct} title={p.desc} onClick={() => setAcct(p.acct)}
                          className={cn("inline-flex h-[28px] items-center rounded-full border px-2.5 text-[11px] font-bold transition-colors", acct === p.acct ? "border-[#0a66c2] bg-[#0a66c2] text-white" : "border-[#e6e9f0] bg-white text-[#5b6476] hover:border-[#c6dcf5] hover:bg-[#eaf2fc] hover:text-[#0a66c2]")}>{p.label}</button>
                      ))}
                    </div>
                    <p className="text-[11.5px] text-[#8790a2]">{PRESETS.find(p => p.acct === acct)?.desc ?? "Nomor bebas — engine akan memeriksa bukti terdaftar untuk nomor ini."}</p>
                    <div><label className={labelCls}>Nominal (Rp)</label>
                      <input className={inputCls} value={amount} onChange={e => setAmount(e.target.value)} inputMode="numeric" placeholder="250000" /></div>
                    <div><label className={labelCls}>Catatan</label>
                      <input className={inputCls} value={note} onChange={e => setNote(e.target.value)} placeholder="Catatan transfer" /></div>
                    <button disabled={sending} onClick={sendTransfer} className={cn(btnPrimary, "h-[44px] w-full text-[15px]")}>
                      <Send className="h-4 w-4" /> {sending ? "Memproses…" : "Kirim"}
                    </button>
                    <p className="text-[10px] leading-relaxed text-[#8790a2]">Idempotency-Key per pengiriman: <code className="break-all">{idemKey.slice(0, 18)}…</code> — mencegah saldo terpotong ganda bila tombol diklik dua kali / jaringan retry.</p>
                  </div>
                )}
              </div>
            </div>
          </div>
          <p className="mx-auto mt-3 max-w-[360px] text-center text-[11px] text-[#8790a2]">Mockup ponsel demo — data 100% sintetis, tidak ada uang asli.</p>
        </div>

        <div className="space-y-5">
          {/* Consent onboarding */}
          <Card>
            <CardHeader
              title={<span className="flex items-center gap-2"><Shield className="h-5 w-5 text-[#0a66c2]" /> Persetujuan Sukarela</span>}
              sub="Opsional & dapat dimatikan kapan saja. Tanpa persetujuan eksplisit, perlindungan tidak akan menyala."
              action={
                <button role="switch" aria-checked={enabled} onClick={() => setEnabled(v => !v)} title={enabled ? "Nonaktifkan REM TANGAN" : "Aktifkan REM TANGAN"}
                  className={cn("relative h-7 w-12 flex-none rounded-full transition-colors", enabled ? "bg-[#0a66c2]" : "bg-[#d7dce5]")}>
                  <span className={cn("absolute top-1 h-5 w-5 rounded-full bg-white shadow transition-all", enabled ? "left-6" : "left-1")} />
                </button>
              }
            />
            <div className="grid gap-4">
              <div>
                <label className={labelCls}>Jeda refleksi (cooling-off)</label>
                <div className="flex flex-wrap gap-1.5">
                  {DELAYS.map(d => <button key={d.s} onClick={() => setDelay(d.s)} className={cn("inline-flex h-[32px] items-center rounded-full border px-3 text-[12px] font-semibold transition-colors", delay === d.s ? "border-[#0a66c2] bg-[#0a66c2] text-white" : "border-[#e6e9f0] bg-white text-[#5b6476] hover:border-[#c6dcf5] hover:bg-[#eaf2fc]")}>{d.label}</button>)}
                </div>
                <p className="mt-2 text-[11.5px] text-[#8790a2]">15 dtk dipakai untuk demo agar alur bisa dilihat juri tanpa menunggu lama.</p>
              </div>
              <div className="rounded-[11px] bg-[#f7f8fb] p-3">
                <label className="flex cursor-pointer items-start gap-2 text-[12.5px] leading-relaxed text-[#5b6476]">
                  <input type="checkbox" checked={consentCheck} onChange={e => setConsentCheck(e.target.checked)} className="mt-0.5 h-4 w-4 accent-[#0a66c2]" />
                  <span>Saya memahami dan <strong className="text-[#101828]">secara sukarela</strong> menyetujui jeda refleksi REM TANGAN. Saya tahu saya dapat mematikannya kapan saja, dan persetujuan ini bersifat opsional.</span>
                </label>
                {prot?.consent_accepted_at && <p className="mt-2 flex items-center gap-1 text-[11.5px] font-semibold text-[#0f9a5a]"><CheckCircle2 className="h-3.5 w-3.5" /> Persetujuan tercatat: {formatDateTime(prot.consent_accepted_at)} · kebijakan {prot.review_policy_version}</p>}
              </div>
            </div>
            <div className="mt-4 flex flex-wrap items-center gap-2">
              <button disabled={savingProt} onClick={saveProtection} className={btnPrimary}>{savingProt ? "Menyimpan…" : "Simpan Pengaturan Perlindungan"}</button>
            </div>
            <NoteBox icon={<Info className="h-4 w-4" />} className="mt-4">
              PUT /api/me/protection — backend menolak (400) bila aktif tanpa consent.
            </NoteBox>
          </Card>

          {/* Demo target quick-copy (.list .row) */}
          <Card>
            <CardHeader title="Target Demo" sub="Klik baris untuk mengisi nomor tujuan di ponsel." />
            <div>
              {PRESETS.map(p => (
                <button key={p.acct} type="button" onClick={() => setAcct(p.acct)} title={p.desc}
                  className="group flex w-full items-center gap-3 border-t border-[#e6e9f0] py-3 text-left first:border-t-0 first:pt-[2px]">
                  <span className="min-w-0 flex-1">
                    <b className="block truncate font-mono text-[13.5px] font-bold leading-[1.35] text-[#101828] group-hover:text-[#0a66c2]">{p.acct}</b>
                    <span className="block truncate text-[12.5px] leading-[1.4] text-[#8790a2]">{p.desc}</span>
                  </span>
                  <StatusPill tone={p.tone}>{acct === p.acct ? "Terpilih" : p.pill}</StatusPill>
                </button>
              ))}
            </div>
          </Card>

          {/* Held list */}
          <Card>
            <CardHeader title={<span className="flex items-center gap-2"><Clock className="h-4 w-4 text-[#b86e00]" /> Transaksi Tertahan / Dalam Peninjauan</span>} />
            {heldList.length === 0 ? (
              <EmptyState icon={<Clock className="h-6 w-6 text-[#8790a2]" />}>Belum ada transaksi tertahan. Coba preset <strong>8801-0003 BUKTI KUAT</strong> dari mockup ponsel.</EmptyState>
            ) : (
              <div>
                {heldList.map(t => (
                  <ListRow key={t.id} className="flex-wrap">
                    <Landmark className="h-4 w-4 flex-none text-[#8790a2]" />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-mono text-[13.5px] font-bold text-[#101828]">{t.target_account_number} · {formatIDR(t.amount)}</span>
                      <span className="block text-[12px] text-[#8790a2]">{txLabel[t.status]}{t.hold_until ? ` · s.d. ${formatDateTime(t.hold_until)}` : ""}</span>
                    </span>
                    <StatusPill tone={engineTone[t.engine_decision]}>{engineLabel[t.engine_decision]}</StatusPill>
                    <span className="flex gap-1.5">
                      <button disabled={acting} onClick={() => cancelHeld(t.id)} className={cn(btnPrimary, "h-[34px] px-3 text-[12px]")}>Batalkan</button>
                      <button disabled={acting} onClick={() => requestReview(t.id)} className={cn(btnGhost, "h-[34px] px-3 text-[12px]")}><Flag className="h-3.5 w-3.5" /> Peninjauan</button>
                    </span>
                  </ListRow>
                ))}
              </div>
            )}
          </Card>
        </div>
      </div>

      {/* History — full width */}
      <Card>
        <CardHeader title="Riwayat Mutasi" sub="Keputusan engine deterministik — transfer NORMAL selesai seketika dan bukan jaminan keamanan absolut." />
        {txs.length === 0 ? (
          <EmptyState icon={<Landmark className="h-6 w-6 text-[#8790a2]" />}>Belum ada transaksi. Kirim transfer demo dari ponsel untuk melihat mutasi di sini.</EmptyState>
        ) : (
          <DataTableWrap>
            <thead><tr><th className={thCls}>Waktu</th><th className={thCls}>Tujuan</th><th className={thCls}>Nominal</th><th className={thCls}>Status</th><th className={thCls}>Engine Decision</th></tr></thead>
            <tbody>{txs.map(t => (
              <tr key={t.id} className="hover:bg-[#f7f8fb]">
                <td className={cn(tdCls, "text-[12px] text-[#8790a2]")}>{formatDateTime(t.created_at)}</td>
                <td className={tdCls}><span className="font-mono font-semibold text-[#101828]">{t.target_account_number}</span><div className="text-[11px] text-[#8790a2]">{t.target_bank_name}{t.note ? ` · ${t.note}` : ""}</div></td>
                <td className={cn(tdCls, "font-semibold text-[#101828]")}>{formatIDR(t.amount)}</td>
                <td className={tdCls}><StatusPill tone={txTone[t.status]}>{txLabel[t.status]}</StatusPill></td>
                <td className={cn(tdCls, "whitespace-normal")}><StatusPill tone={engineTone[t.engine_decision]}>{t.engine_decision}</StatusPill>{t.engine_decision === "NORMAL" && <div className="mt-0.5 text-[10px] italic text-[#8790a2]">bukan jaminan keamanan absolut</div>}</td>
              </tr>
            ))}</tbody>
          </DataTableWrap>
        )}
      </Card>

      {/* HELD modal — calm white card, --e3 shadow */}
      {held && (
        <div className={modalOverlayCls} role="dialog" aria-modal="true">
          <div className={cn(modalPanelCls, "max-w-lg")}>
            <div className="flex items-start justify-between gap-3">
              <div>
                <StatusPill tone="warn">Ditahan — jeda refleksi</StatusPill>
                <h2 className="mt-2 text-[18px] font-extrabold tracking-[-0.01em] text-[#101828]">Transfer Ditahan — {formatIDR(held.tx.amount)}</h2>
                <p className="text-[12.5px] text-[#8790a2]">ke {held.tx.target_account_number} · {held.tx.target_bank_name}</p>
              </div>
              <button onClick={() => setHeld(null)} className="grid h-[30px] w-[30px] flex-none place-items-center rounded-[8px] text-[#8790a2] hover:bg-[#f7f8fb] hover:text-[#101828]" aria-label="Tutup dialog"><X className="h-5 w-5" /></button>
            </div>
            <p className="mt-3 text-[13.5px] leading-relaxed text-[#5b6476]">Transaksi ini <strong className="text-[#101828]">ditahan</strong> karena engine menemukan <StatusPill tone="bad">BUKTI_KUAT</StatusPill> yang masih berlaku pada rekening tujuan. Ini <strong className="text-[#101828]">bukan vonis</strong> bahwa transfer Anda salah — hanya jeda untuk berpikir. <strong className="text-[#101828]">Saldo tetap 100% utuh.</strong></p>
            {held.evidence && <div className="mt-3 rounded-[11px] bg-[#f7f8fb] p-3 text-[13px] text-[#5b6476]"><div className="text-[11px] font-bold tracking-wide text-[#8790a2]">RINGKASAN BUKTI</div><p className="mt-1">{held.evidence.extracted_summary ?? "—"}</p><p className="mt-1 text-[12px] text-[#8790a2]">Sumber: {String(held.evidence.source_name ?? held.evidence.source_doc_id ?? "—")} · Divalidasi: {String(held.evidence.validated_by ?? "AI Evidence Agent")} · Berlaku s.d. {formatDateTime(held.evidence.expires_at)}</p></div>}
            <div className="mt-3 flex items-center gap-2 rounded-[11px] bg-[#eaf2fc] px-3 py-2.5 text-[13px] font-bold text-[#0a66c2]"><Clock className="h-5 w-5" /> Jeda refleksi tersisa: {formatCountdown(remaining)}</div>
            <div className="mt-4 grid gap-2 sm:grid-cols-2">
              <button disabled={acting} onClick={() => cancelHeld(held.tx.id)} className={btnPrimary}>Batalkan Transaksi</button>
              <button disabled={acting} onClick={() => requestReview(held.tx.id)} className={btnGhost}>Ajukan Peninjauan</button>
            </div>
            <p className="mt-2 text-center text-[11px] text-[#8790a2]">Tutup dialog ini untuk melanjutkan — transaksi tetap HELD di daftar hingga Anda bertindak.</p>
          </div>
        </div>
      )}
    </div>
  );
}
