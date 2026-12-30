"use client";
import { useEffect, useRef, useState } from "react";
import { Check } from "lucide-react";
import type { EvidenceRecord, Transaction } from "@/lib/types";
import { formatClock, formatDate, formatDateTime, formatIDR, isReleased } from "@/lib/format";
import { Brake } from "./Brake";
import { Button } from "./ui";

const REFLECTION_PROMPTS = [
  "Apakah transfer ini benar-benar kamu butuhkan sekarang?",
  "Sudahkah kamu memeriksa ulang nomor dan identitas penerima?",
] as const;

/**
 * Layar penahanan di dalam drawer kanan.
 * Urutan hierarki: status → uang belum terkirim → nominal & tujuan → alasan & bukti
 * → reflection prompt → countdown → aksi pengguna (Batalkan paling menonjol).
 */
export default function HoldScreen({ tx, evidence, acting, onResume, onCancel, onReview, onBack }: {
  tx: Transaction; evidence: EvidenceRecord | null; acting: boolean;
  onResume: () => void; onCancel: () => void; onReview: () => void; onBack: () => void;
}) {
  const [now, setNow] = useState(() => Date.now());
  const [pulled, setPulled] = useState(false);
  const [checked, setChecked] = useState<boolean[]>([false, false]);
  const titleRef = useRef<HTMLHeadingElement>(null);

  const released = isReleased(tx);
  const upheld = tx.review_status === "APPROVED";
  const noun = tx.merchant_name ? "pembayaran" : "transfer";

  useEffect(() => {
    titleRef.current?.focus({ preventScroll: true });
    const start = setTimeout(() => setPulled(true), 80);
    const tick = setInterval(() => setNow(Date.now()), 1000);
    return () => { clearTimeout(start); clearInterval(tick); };
  }, []);

  const end = tx.hold_until ? new Date(tx.hold_until).getTime() : now;
  const total = Math.max(1, end - new Date(tx.created_at).getTime());
  const remaining = released ? 0 : Math.max(0, end - now);
  const progress = released ? 100 : Math.min(100, Math.max(0, ((total - remaining) / total) * 100));
  const done = remaining === 0;
  const validatedAt = evidence?.updated_at ?? evidence?.created_at ?? null;

  const togglePrompt = (idx: number) =>
    setChecked(prev => prev.map((v, i) => (i === idx ? !v : v)));

  return (
    <div className="on-console relative flex min-w-0 flex-1 flex-col overflow-hidden bg-console px-6 pb-6 pt-5 text-console-ink">
      {/* Latar simulasi tuas rem beropasitas rendah agar pesan utama tetap dominan */}
      <Brake
        pulled={pulled && !released}
        timeLeft={remaining / total}
        className="pointer-events-none absolute -right-8 top-12 z-0 w-[320px] opacity-[0.28]"
      />

      <div className="relative z-10 flex flex-1 flex-col">
        {/* 1. Status penahanan */}
        <span className={`mb-2 inline-flex w-fit items-center gap-1.5 rounded-md border px-2.5 py-0.5 text-[12px] font-bold ${released ? "border-[#47c26c] text-[#9ee8b5]" : "border-[#f5a80c] bg-[#f5a80c] text-[#0f1f45]"}`}>
          {released ? "Dilepas peninjau" : done ? "Jeda selesai" : "Transaksi ditahan sementara"}
        </span>

        {/* 2. Tegas bahwa uang belum terkirim */}
        <h2 ref={titleRef} tabIndex={-1} className="text-[25px] font-bold leading-8 tracking-[-0.025em]">
          {released ? `${noun[0].toUpperCase() + noun.slice(1)} boleh dilanjutkan` : "Uangmu belum terkirim"}
        </h2>

        {/* 3. Nominal dan tujuan */}
        <p className="mt-1 break-words text-[14px] text-console-ink-2">
          {formatIDR(tx.amount)} ke <span className="font-semibold text-console-ink">{tx.merchant_name ? `${tx.merchant_name} ` : ""}</span>
          <span className="font-mono text-[13px]">{tx.target_account_number}</span>
        </p>

        {/* 4. Alasan penahanan + sumber + waktu validasi bukti */}
        <p role="status" className="mt-3.5 text-[13.5px] leading-5 text-console-ink/95">
          {released
            ? "Peninjau menolak bukti untuk tujuan ini, jadi penahanannya dilepas. Uang baru terkirim jika kamu menekan Tetap kirim."
            : done
              ? `${upheld ? "Peninjau sudah memeriksa dan buktinya tetap memenuhi kriteria. " : ""}Jeda sudah berakhir, tetapi uang belum terkirim. Sekarang kamu yang memutuskan.`
              : upheld
                ? "Peninjau sudah memeriksa dan bukti tetap memenuhi kriteria sistem. Transaksi ditahan sampai jeda habis."
                : "Ada bukti kuat berdasarkan kriteria sistem untuk tujuan ini, sehingga jeda sukarela yang kamu pilih aktif. Ini bukan tuduhan terhadapmu."}
        </p>

        {(released || upheld) && tx.review_notes && (
          <div className="mt-3 rounded-xl border border-console-line/80 bg-console-2/85 p-3">
            <p className="text-[11.5px] font-semibold text-console-ink-2">Alasan peninjau</p>
            <p className="mt-0.5 break-words text-[13px] leading-5">{tx.review_notes}</p>
          </div>
        )}

        {evidence && !released && (
          <div className="mt-3 rounded-xl border border-console-line/80 bg-console-2/65 px-3.5 py-3 text-[12.5px] leading-5 text-console-ink-2">
            {evidence.extracted_summary !== tx.review_notes && (
              <p className="mb-1.5 break-words text-[13px] font-medium text-console-ink">
                {evidence.extracted_summary ?? "Ringkasan bukti belum ditulis."}
              </p>
            )}
            <dl className="grid gap-x-3 gap-y-1 text-[12px] sm:grid-cols-2">
              <div>
                <dt className="text-console-ink-2/80">Sumber</dt>
                <dd className="break-words font-medium text-console-ink">
                  {String(evidence.source_name ?? evidence.source_doc_id ?? "Belum tercatat")}
                </dd>
              </div>
              <div>
                <dt className="text-console-ink-2/80">Divalidasi oleh</dt>
                <dd className="font-medium text-console-ink">{String(evidence.validated_by ?? "Peninjau")}</dd>
              </div>
              <div>
                <dt className="text-console-ink-2/80">Terakhir divalidasi</dt>
                <dd className="font-medium text-console-ink">{validatedAt ? formatDateTime(validatedAt) : "Belum tercatat"}</dd>
              </div>
              <div>
                <dt className="text-console-ink-2/80">Berlaku sampai</dt>
                <dd className="font-medium text-console-ink">{formatDate(evidence.expires_at)}</dd>
              </div>
            </dl>
          </div>
        )}

        {/* 5. Reflection prompts singkat — bukan timer kosong */}
        {!released && (
          <div className="mt-3 rounded-xl border border-console-line/80 bg-console-2/65 px-3.5 py-3">
            <p className="mb-2 text-[12px] font-semibold text-console-ink-2">Cek sebentar sebelum memutuskan</p>
            <ul className="space-y-2">
              {REFLECTION_PROMPTS.map((q, idx) => {
                const isChecked = checked[idx];
                return (
                  <li key={q}>
                    <button
                      type="button"
                      role="checkbox"
                      aria-checked={isChecked}
                      onClick={() => togglePrompt(idx)}
                      className="flex w-full items-start gap-2.5 text-start text-[12.5px] leading-4 text-console-ink/95 transition-colors hover:text-console-ink"
                    >
                      <span
                        aria-hidden="true"
                        className={`mt-0.5 grid h-4 w-4 flex-none place-items-center rounded border transition-colors ${isChecked ? "border-[#f5a80c] bg-[#f5a80c] text-[#0f1f45]" : "border-console-line bg-console/60"}`}
                      >
                        {isChecked && <Check className="h-3 w-3 stroke-[3]" />}
                      </span>
                      <span>{q}</span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </div>
        )}

        {/* 6. Countdown */}
        {!released && (
          <div className="mt-3.5 rounded-xl border border-console-line/80 bg-console-2/80 px-4 py-3 backdrop-blur-[2px]">
            <div className="flex items-baseline justify-between gap-3">
              <span role="timer" className="font-sign text-[42px] leading-none tracking-[0.01em]">{formatClock(remaining)}</span>
              <span className="text-[12.5px] font-medium text-console-ink-2">{done ? "Menunggu keputusanmu" : "Sisa jeda"}</span>
            </div>
            <div className="mt-2.5 h-2 w-full overflow-hidden rounded-full bg-console-line">
              <div className="h-full rounded-full bg-[#f5a80c] transition-[width] duration-700 ease-linear" style={{ width: `${progress}%` }} />
            </div>
          </div>
        )}

        {/* 7. Aksi pengguna — Batalkan paling menonjol */}
        <div className="mt-auto grid gap-2 pt-5">
          {released && <Button variant="consoleSolid" size="lg" disabled={acting} onClick={onResume}>Tetap kirim</Button>}
          <Button variant={released ? "console" : "consoleSolid"} size="lg" disabled={acting} onClick={onCancel}>Batalkan {noun}</Button>
          {done && !released && <Button variant="console" size="lg" disabled={acting} onClick={onResume}>Tetap kirim</Button>}
          {!released && <Button variant="console" size="lg" disabled={acting} onClick={onReview}>{upheld ? "Minta ditinjau lagi" : "Minta peninjauan"}</Button>}
          <button type="button" onClick={onBack} className="min-h-9 rounded-xl text-[13px] font-semibold text-console-ink-2 transition-colors hover:text-console-ink">Putuskan nanti</button>
        </div>
      </div>
    </div>
  );
}
