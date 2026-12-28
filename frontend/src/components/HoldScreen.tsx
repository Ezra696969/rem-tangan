"use client";
import { useEffect, useRef, useState } from "react";
import type { EvidenceRecord, Transaction } from "@/lib/types";
import { formatClock, formatDate, formatIDR, isReleased } from "@/lib/format";
import { Brake } from "./Brake";
import { Button } from "./ui";

/**
 * Layar penahanan di dalam drawer kanan.
 * Simulasi mekanisme hold/detent ditempatkan sebagai latar arsitektural beropasitas rendah
 * supaya terasa tenang, serius, dan fungsional — bukan ilustrasi mainan.
 */
export default function HoldScreen({ tx, evidence, acting, onResume, onCancel, onReview, onBack }: {
  tx: Transaction; evidence: EvidenceRecord | null; acting: boolean;
  onResume: () => void; onCancel: () => void; onReview: () => void; onBack: () => void;
}) {
  const [now, setNow] = useState(() => Date.now());
  const [pulled, setPulled] = useState(false);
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

  return (
    <div className="on-console relative flex min-w-0 flex-1 flex-col overflow-hidden bg-console px-6 pb-6 pt-5 text-console-ink">
      {/* Latar simulasi tuas rem awal (berubah tertarik -34° & gerigi menyala sesuai kondisi jeda) */}
      <Brake
        pulled={pulled && !released}
        timeLeft={remaining / total}
        className="pointer-events-none absolute -right-8 top-14 z-0 w-[330px] opacity-45"
      />

      <div className="relative z-10 flex flex-1 flex-col">
        <span className={`mb-2.5 inline-flex w-fit items-center gap-1.5 rounded-md border px-2.5 py-0.5 text-[12px] font-bold ${released ? "border-[#47c26c] text-[#9ee8b5]" : "border-[#f5a80c] bg-[#f5a80c] text-[#0f1f45]"}`}>
          {released ? "Dilepas peninjau" : done ? "Jeda selesai" : "Jeda pengunci aktif"}
        </span>
        <h2 ref={titleRef} tabIndex={-1} className="text-[26px] font-bold leading-8 tracking-[-0.025em]">
          {released ? `${noun[0].toUpperCase() + noun.slice(1)} boleh dilanjutkan` : done ? "Jeda sudah selesai" : "Tarik napas sebentar"}
        </h2>
        <p className="mt-1 break-words text-[14px] text-console-ink-2">
          {formatIDR(tx.amount)} ke <span className="font-semibold text-console-ink">{tx.merchant_name ? `${tx.merchant_name} ` : ""}</span>
          <span className="font-mono text-[13px]">{tx.target_account_number}</span>
        </p>

        {!released && (
          <div className="mt-6 rounded-xl border border-console-line/80 bg-console-2/80 px-4 py-4 backdrop-blur-[2px]">
            <div className="flex items-baseline justify-between gap-3">
              <span role="timer" className="font-sign text-[52px] leading-none tracking-[0.01em]">{formatClock(remaining)}</span>
              <span className="text-[13px] font-medium text-console-ink-2">{done ? "Menunggu keputusanmu" : "Sisa jeda"}</span>
            </div>
            <div className="mt-3.5 h-2 w-full overflow-hidden rounded-full bg-console-line">
              <div className="h-full rounded-full bg-[#f5a80c] transition-[width] duration-700 ease-linear" style={{ width: `${progress}%` }} />
            </div>
          </div>
        )}

        <p role="status" className="mt-5 text-[14px] leading-6 text-console-ink/95">
          {released
            ? "Peninjau menolak bukti soal tujuan ini, jadi penahanannya dilepas. Uangmu belum terkirim sampai kamu menekan Tetap kirim."
            : done
              ? `${upheld ? "Peninjau sudah memeriksa, dan buktinya tetap kuat. " : ""}Jedanya sudah habis, tapi uangmu belum terkirim. Sekarang kamu yang memutuskan.`
              : upheld
                ? "Peninjau sudah memeriksa, dan buktinya tetap kuat. Uangmu tetap ditahan sampai jedanya habis."
                : "Uangmu belum berpindah. Ada bukti kuat soal tujuan ini, jadi berhenti dulu sesuai jeda yang kamu pilih. Ini bukan tuduhan terhadapmu."}
        </p>

        {(released || upheld) && tx.review_notes && (
          <div className="mt-4 rounded-xl bg-console-2/90 p-3.5">
            <p className="text-[12px] font-semibold text-console-ink-2">Alasan peninjau</p>
            <p className="mt-1 break-words text-[13.5px] leading-5">{tx.review_notes}</p>
          </div>
        )}
        {evidence && !released && (
          <div className="mt-4 rounded-xl border border-console-line/80 bg-console-2/50 px-3.5 py-3 text-[13px] leading-5 text-console-ink-2">
            {evidence.extracted_summary !== tx.review_notes && <p className="mb-1 break-words text-[13.5px] text-console-ink">{evidence.extracted_summary ?? "Ringkasan bukti belum ditulis."}</p>}
            <p className="break-words">
              {String(evidence.source_name ?? evidence.source_doc_id ?? "Sumber belum tercatat")}. Diputuskan oleh {String(evidence.validated_by ?? "peninjau").toLowerCase()}, berlaku sampai {formatDate(evidence.expires_at)}.
            </p>
          </div>
        )}

        <div className="mt-auto grid gap-2.5 pt-6">
          {released && <Button variant="consoleSolid" size="lg" disabled={acting} onClick={onResume}>Tetap kirim</Button>}
          <Button variant={released ? "console" : "consoleSolid"} size="lg" disabled={acting} onClick={onCancel}>Batalkan {noun}</Button>
          {done && !released && <Button variant="console" size="lg" disabled={acting} onClick={onResume}>Tetap kirim</Button>}
          {!released && <Button variant="console" size="lg" disabled={acting} onClick={onReview}>{upheld ? "Minta ditinjau lagi" : "Minta peninjauan"}</Button>}
          <button type="button" onClick={onBack} className="min-h-10 rounded-xl text-[13.5px] font-semibold text-console-ink-2 transition-colors hover:text-console-ink">Putuskan nanti</button>
        </div>
      </div>
    </div>
  );
}
