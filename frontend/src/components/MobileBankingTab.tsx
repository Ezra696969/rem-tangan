"use client";
import { useEffect, useMemo, useState } from "react";
import { Shield, ShieldAlert, Send, RotateCcw, Clock, X, Flag, CheckCircle2, Eye, EyeOff, Landmark, TriangleAlert } from "lucide-react";
import type { EvidenceRecord, MeAccount, Role, Transaction } from "@/lib/types";
import { api, newIdempotencyKey, ApiError } from "@/lib/api";
import { formatIDR, formatDateTime, formatCountdown, engineLabel, engineTone, txLabel, txTone } from "@/lib/format";
import { Badge, Empty, btnAmber, btnGhost, btnPrimary, cardCls, inputCls, labelCls } from "./ui";
import { cn } from "@/lib/utils";

const PRESETS = [
  { acct: "8801-0001", label: "8801-0001 NORMAL", desc: "Tanpa bukti → langsung selesai" },
  { acct: "8801-0002", label: "8801-0002 BELUM PASTI", desc: "Bukti belum pasti → antrean review" },
  { acct: "8801-0003", label: "8801-0003 BUKTI KUAT", desc: "Bukti kuat valid → HELD + countdown" },
  { acct: "8801-0004", label: "8801-0004 KEDALUWARSA", desc: "Bukti kedaluwarsa → diabaikan" },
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
    <div className="grid gap-5 lg:grid-cols-[380px_1fr]">
      {/* LEFT: phone */}
      <div>
        <div className="mx-auto w-full max-w-[360px] rounded-[2rem] border border-slate-800 bg-slate-900 p-2 shadow-xl">
          <div className="overflow-hidden rounded-[1.7rem] bg-[#F6F8FB]">
            <div className="bg-[#0F766E] px-5 pb-5 pt-6 text-white">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2"><span className="flex h-8 w-8 items-center justify-center rounded-full bg-white/15 font-bold">B</span><div><div className="text-sm font-bold">Budi Santoso</div><div className="text-[11px] text-teal-100">1001-9900-01 · Bank Nusantara Simulasi</div></div></div>
                <button onClick={() => setShowBalance(v => !v)} className="text-teal-100" title="Tampilkan/sembunyikan saldo">{showBalance ? <Eye className="h-4 w-4" /> : <EyeOff className="h-4 w-4" />}</button>
              </div>
              <div className="mt-4 text-[11px] text-teal-100">Saldo Fiktif (demo)</div>
              <div className="text-2xl font-extrabold tracking-tight">{showBalance ? formatIDR(me?.account.balance ?? 5000000) : "Rp ••••••••"}</div>
              <div className="mt-2 flex items-center justify-between">
                <Badge tone={prot?.is_enabled ? "emerald" : "slate"} className="border-white/20 bg-white/15 text-white">
                  {prot?.is_enabled ? <><Shield className="h-3 w-3" /> REM TANGAN AKTIF · jeda {prot.delay_seconds < 60 ? `${prot.delay_seconds} dtk` : `${Math.round(prot.delay_seconds / 60)} mnt`}</> : <><ShieldAlert className="h-3 w-3" /> REM TANGAN NONAKTIF</>}
                </Badge>
                <button onClick={async () => { try { await api.resetBalance(false, role); notify("Saldo direset ke Rp 5.000.000."); await onRefresh(); } catch (e) { notify(e instanceof ApiError ? e.message : "Reset gagal", false); } }}
                  className="inline-flex items-center gap-1 rounded-full bg-white px-2.5 py-1 text-[11px] font-bold text-[#0F766E] hover:bg-teal-50"><RotateCcw className="h-3 w-3" /> Reset Saldo</button>
              </div>
            </div>

            <div className="space-y-3 px-4 py-4">
              {/* Held intervention inline in phone */}
              {held ? (
                <div className="rounded-2xl border border-amber-300 bg-amber-50 p-4">
                  <div className="flex items-start gap-2"><TriangleAlert className="mt-0.5 h-5 w-5 shrink-0 text-[#B45309]" />
                    <div><div className="font-bold text-amber-900">Tunggu — transfer ditahan</div>
                      <p className="mt-1 text-xs leading-relaxed text-amber-900/80">Kami menemukan bukti kuat terkait rekening tujuan. Ini <strong>bukan tuduhan</strong> — ini jeda refleksi sukarela. Saldo Anda <strong>tetap 100% utuh</strong> sampai Anda membatalkan atau meminta peninjauan.</p></div></div>
                  {held.evidence && <div className="mt-3 rounded-lg bg-white/70 p-2.5 text-[11px] leading-relaxed"><strong>Bukti:</strong> {held.evidence.extracted_summary ?? "—"}<br /><span className="text-slate-500">Sumber: {String(held.evidence.source_name ?? held.evidence.source_doc_id ?? "—")} · Berlaku s.d. {formatDateTime(held.evidence.expires_at)}</span></div>}
                  <div className="mt-3 flex items-center gap-2 rounded-lg bg-white px-3 py-2 text-sm font-bold text-[#B45309]"><Clock className="h-4 w-4" /> Sisa jeda: {formatCountdown(remaining)} <span className="text-[10px] font-normal text-slate-500">(berakhir {formatDateTime(held.tx.hold_until)})</span></div>
                  <button disabled={acting} onClick={() => cancelHeld(held.tx.id)} className="mt-3 w-full rounded-xl bg-[#0F766E] py-2.5 text-sm font-bold text-white hover:bg-[#115E59] disabled:opacity-50">Batalkan Transaksi</button>
                  <button disabled={acting} onClick={() => requestReview(held.tx.id)} className="mt-2 w-full rounded-xl border border-[#B45309] bg-white py-2.5 text-sm font-bold text-[#B45309] hover:bg-amber-50 disabled:opacity-50">Ajukan Peninjauan / Salah Sasaran</button>
                </div>
              ) : (
                <div className="space-y-2.5">
                  <label className={labelCls}>Bank / E-Wallet Tujuan</label>
                  <select className={inputCls} value={bank} onChange={e => setBank(e.target.value)}>{BANKS.map(b => <option key={b}>{b}</option>)}</select>
                  <label className={labelCls}>Nomor Rekening Tujuan</label>
                  <input className={inputCls} value={acct} onChange={e => setAcct(e.target.value)} placeholder="8801-0001" inputMode="text" />
                  <div className="flex flex-wrap gap-1.5">
                    {PRESETS.map(p => (
                      <button key={p.acct} title={p.desc} onClick={() => setAcct(p.acct)}
                        className={cn("rounded-full border px-2.5 py-1 text-[11px] font-bold", acct === p.acct ? "border-[#0F766E] bg-[#0F766E] text-white" : "border-slate-300 bg-white text-slate-700 hover:border-[#0F766E]")}>{p.label}</button>
                    ))}
                  </div>
                  <p className="text-[11px] text-slate-500">{PRESETS.find(p => p.acct === acct)?.desc ?? "Nomor bebas — engine akan memeriksa bukti terdaftar untuk nomor ini."}</p>
                  <label className={labelCls}>Nominal (Rp)</label>
                  <input className={inputCls} value={amount} onChange={e => setAmount(e.target.value)} inputMode="numeric" placeholder="250000" />
                  <label className={labelCls}>Catatan</label>
                  <input className={inputCls} value={note} onChange={e => setNote(e.target.value)} placeholder="Catatan transfer" />
                  <button disabled={sending} onClick={sendTransfer} className={cn(btnPrimary, "w-full py-3 text-base")}>
                    <Send className="h-4 w-4" /> {sending ? "Memproses…" : "Kirim"}
                  </button>
                  <p className="text-[10px] leading-relaxed text-slate-400">Idempotency-Key per pengiriman: <code className="break-all">{idemKey.slice(0, 18)}…</code> — mencegah saldo terpotong ganda bila tombol diklik dua kali / jaringan retry.</p>
                </div>
              )}
            </div>
          </div>
        </div>
        <p className="mx-auto mt-3 max-w-[360px] text-center text-[11px] text-slate-400">Mockup ponsel demo — data 100% sintetis, tidak ada uang asli.</p>
      </div>

      {/* RIGHT */}
      <div className="space-y-5">
        {/* Consent onboarding */}
        <section className={cn(cardCls, "p-5")}>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div><h2 className="flex items-center gap-2 font-bold"><Shield className="h-5 w-5 text-[#0F766E]" /> Persetujuan Sukarela — Consent Onboarding</h2>
              <p className="mt-0.5 text-xs text-slate-500">Opsional & dapat dimatikan kapan saja. Tanpa persetujuan eksplisit, perlindungan tidak akan menyala.</p></div>
            <button role="switch" aria-checked={enabled} onClick={() => setEnabled(v => !v)}
              className={cn("relative h-7 w-12 rounded-full transition-colors", enabled ? "bg-[#0F766E]" : "bg-slate-300")}>
              <span className={cn("absolute top-1 h-5 w-5 rounded-full bg-white shadow transition-all", enabled ? "left-6" : "left-1")} />
            </button>
          </div>
          <div className="mt-4 grid gap-4 sm:grid-cols-2">
            <div>
              <label className={labelCls}>Jeda refleksi (cooling-off)</label>
              <div className="flex flex-wrap gap-1.5">
                {DELAYS.map(d => <button key={d.s} onClick={() => setDelay(d.s)} className={cn("rounded-full border px-3 py-1.5 text-xs font-semibold", delay === d.s ? "border-[#0F766E] bg-[#0F766E] text-white" : "border-slate-300 bg-white hover:border-[#0F766E]")}>{d.label}</button>)}
              </div>
              <p className="mt-2 text-[11px] text-slate-400">15 dtk dipakai untuk demo agar alur bisa dilihat juri tanpa menunggu lama.</p>
            </div>
            <div className="rounded-xl bg-[#F6F8FB] p-3">
              <label className="flex cursor-pointer items-start gap-2 text-xs leading-relaxed text-slate-700">
                <input type="checkbox" checked={consentCheck} onChange={e => setConsentCheck(e.target.checked)} className="mt-0.5 h-4 w-4 accent-[#0F766E]" />
                <span>Saya memahami dan <strong>secara sukarela</strong> menyetujui jeda refleksi REM TANGAN. Saya tahu saya dapat mematikannya kapan saja, dan persetujuan ini bersifat opsional.</span>
              </label>
              {prot?.consent_accepted_at && <p className="mt-2 flex items-center gap-1 text-[11px] font-semibold text-emerald-700"><CheckCircle2 className="h-3.5 w-3.5" /> Persetujuan tercatat: {formatDateTime(prot.consent_accepted_at)} · kebijakan {prot.review_policy_version}</p>}
            </div>
          </div>
          <div className="mt-4 flex flex-wrap items-center gap-2">
            <button disabled={savingProt} onClick={saveProtection} className={btnPrimary}>{savingProt ? "Menyimpan…" : "Simpan Pengaturan Perlindungan"}</button>
            <span className="text-[11px] text-slate-400">PUT /api/me/protection — backend menolak (400) bila aktif tanpa consent.</span>
          </div>
        </section>

        {/* Held list */}
        <section className={cn(cardCls, "p-5")}>
          <h3 className="flex items-center gap-2 font-bold"><Clock className="h-4 w-4 text-[#B45309]" /> Transaksi Tertahan / Dalam Peninjauan</h3>
          {heldList.length === 0 ? <div className="mt-3"><Empty>Belum ada transaksi tertahan. Coba preset <strong>8801-0003 BUKTI KUAT</strong> dari mockup ponsel.</Empty></div> : (
            <ul className="mt-3 space-y-2">
              {heldList.map(t => (
                <li key={t.id} className="flex flex-wrap items-center gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2.5 text-sm">
                  <Landmark className="h-4 w-4 text-[#B45309]" />
                  <span className="font-mono font-bold">{t.target_account_number}</span>
                  <span className="font-semibold">{formatIDR(t.amount)}</span>
                  <Badge tone={txTone[t.status]}>{txLabel[t.status]}</Badge>
                  <Badge tone={engineTone[t.engine_decision]}>{engineLabel[t.engine_decision]}</Badge>
                  {t.hold_until && <span className="text-xs text-slate-500">s.d. {formatDateTime(t.hold_until)}</span>}
                  <span className="ml-auto flex gap-1.5">
                    <button disabled={acting} onClick={() => cancelHeld(t.id)} className={btnPrimary}>Batalkan</button>
                    <button disabled={acting} onClick={() => requestReview(t.id)} className={btnGhost}><Flag className="h-3.5 w-3.5" /> Peninjauan</button>
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>

        {/* History */}
        <section className={cn(cardCls, "p-5")}>
          <h3 className="font-bold">Riwayat Mutasi</h3>
          <p className="mt-0.5 text-xs text-slate-500">Keputusan engine deterministik — transfer NORMAL selesai seketika dan <strong>bukan jaminan keamanan absolut</strong>.</p>
          {txs.length === 0 ? <div className="mt-3"><Empty>Belum ada transaksi. Kirim transfer demo dari ponsel untuk melihat mutasi di sini.</Empty></div> : (
            <div className="mt-3 overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead><tr className="border-b border-[#E2E8F0] text-xs text-slate-500"><th className="py-2 pr-3">Waktu</th><th className="pr-3">Tujuan</th><th className="pr-3">Nominal</th><th className="pr-3">Status</th><th>Engine Decision</th></tr></thead>
                <tbody>{txs.map(t => (
                  <tr key={t.id} className="border-b border-slate-100 hover:bg-slate-50">
                    <td className="whitespace-nowrap py-2 pr-3 text-xs text-slate-500">{formatDateTime(t.created_at)}</td>
                    <td className="py-2 pr-3"><span className="font-mono font-semibold">{t.target_account_number}</span><div className="text-[11px] text-slate-400">{t.target_bank_name}{t.note ? ` · ${t.note}` : ""}</div></td>
                    <td className="whitespace-nowrap py-2 pr-3 font-semibold">{formatIDR(t.amount)}</td>
                    <td className="py-2 pr-3"><Badge tone={txTone[t.status]}>{txLabel[t.status]}</Badge></td>
                    <td className="py-2"><Badge tone={engineTone[t.engine_decision]}>{t.engine_decision}</Badge>{t.engine_decision === "NORMAL" && <div className="mt-0.5 text-[10px] italic text-slate-400">bukan jaminan keamanan absolut</div>}</td>
                  </tr>
                ))}</tbody>
              </table>
            </div>
          )}
        </section>
      </div>

      {/* Full modal when held (in addition to inline phone) */}
      {held && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4" role="dialog" aria-modal="true">
          <div className="w-full max-w-lg rounded-2xl bg-white p-6 shadow-2xl">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2"><span className="flex h-10 w-10 items-center justify-center rounded-full bg-amber-100 text-[#B45309]"><TriangleAlert className="h-5 w-5" /></span>
                <div><h2 className="font-extrabold">Transfer Ditahan — {formatIDR(held.tx.amount)}</h2><p className="text-xs text-slate-500">ke {held.tx.target_account_number} · {held.tx.target_bank_name}</p></div></div>
              <button onClick={() => setHeld(null)} className="rounded-lg p-1 hover:bg-slate-100"><X className="h-5 w-5" /></button>
            </div>
            <p className="mt-3 text-sm leading-relaxed text-slate-600">Transaksi ini <strong>ditahan</strong> karena engine menemukan <Badge tone="red">BUKTI_KUAT</Badge> yang masih berlaku pada rekening tujuan. Ini <strong>bukan vonis</strong> bahwa transfer Anda salah — hanya jeda untuk berpikir. <strong>Saldo tetap 100% utuh.</strong></p>
            {held.evidence && <div className="mt-3 rounded-xl bg-[#F6F8FB] p-3 text-sm"><div className="text-xs font-bold text-slate-500">RINGKASAN BUKTI</div><p className="mt-1">{held.evidence.extracted_summary ?? "—"}</p><p className="mt-1 text-xs text-slate-500">Sumber: {String(held.evidence.source_name ?? held.evidence.source_doc_id ?? "—")} · Divalidasi: {String(held.evidence.validated_by ?? "AI Evidence Agent")} · Berlaku s.d. {formatDateTime(held.evidence.expires_at)}</p></div>}
            <div className="mt-3 flex items-center gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2.5 font-bold text-[#B45309]"><Clock className="h-5 w-5" /> Jeda refleksi tersisa: {formatCountdown(remaining)}</div>
            <div className="mt-4 grid gap-2 sm:grid-cols-2">
              <button disabled={acting} onClick={() => cancelHeld(held.tx.id)} className={btnPrimary}>Batalkan Transaksi</button>
              <button disabled={acting} onClick={() => requestReview(held.tx.id)} className={btnAmber}>Ajukan Peninjauan / Salah Sasaran</button>
            </div>
            <p className="mt-2 text-center text-[11px] text-slate-400">Tutup dialog ini untuk melanjutkan — transaksi tetap HELD di daftar hingga Anda bertindak.</p>
          </div>
        </div>
      )}
    </div>
  );
}
