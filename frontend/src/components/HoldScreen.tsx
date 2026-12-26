"use client";
import { useEffect, useRef, useState } from "react";
import type { EvidenceRecord, Transaction } from "@/lib/types";
import { formatClock, formatDate, formatIDR, isReleased } from "@/lib/format";
import { Brake } from "./Brake";
import { Button, TxTarget } from "./ui";

/** Layar ponsel saat transfer ditahan. Tuas tetap tertarik sampai pengguna mengambil keputusan atau peninjau melepasnya. */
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
    titleRef.current?.scrollIntoView({ block: "nearest" });
    const start = setTimeout(() => setPulled(true), 60);
    const tick = setInterval(() => setNow(Date.now()), 1000);
    return () => { clearTimeout(start); clearInterval(tick); };
  }, []);

  const end = tx.hold_until ? new Date(tx.hold_until).getTime() : now;
  const total = Math.max(1, end - new Date(tx.created_at).getTime());
  const remaining = released ? 0 : Math.max(0, end - now);
  const done = remaining === 0;

  return (
    <div className="on-console flex min-w-0 flex-1 flex-col bg-console px-5 pb-5 pt-6 text-console-ink">
      <h2 ref={titleRef} tabIndex={-1} className="scroll-mt-28 text-[20px] font-semibold leading-7 first-letter:uppercase">{noun} {released ? "boleh dilanjutkan" : "ditahan"}</h2>
      <p className="mt-1 break-words text-console-ink-2">{formatIDR(tx.amount)} ke <TxTarget tx={tx} /></p>

      <Brake pulled={pulled && !released} timeLeft={remaining / total} className="mt-4" />

      {!released && (
        <div className="mt-4 flex items-baseline gap-3">
          <span role="timer" className="text-[40px] font-medium leading-none tracking-[-0.02em]">{formatClock(remaining)}</span>
          <span className="text-console-ink-2">{done ? "jeda selesai" : "sisa jeda"}</span>
        </div>
      )}
      <p role="status" className="mt-3">
        {released
          ? "Peninjau menolak bukti soal tujuan ini, jadi penahanannya dilepas. Uangmu belum terkirim sampai kamu menekan Tetap kirim."
          : done
            ? `${upheld ? "Peninjau sudah memeriksa, dan buktinya tetap kuat. " : ""}Jedanya sudah habis, tapi uangmu belum terkirim. Sekarang kamu yang memutuskan.`
            : upheld
              ? "Peninjau sudah memeriksa, dan buktinya tetap kuat. Uangmu tetap ditahan sampai jedanya habis."
              : "Uangmu belum berpindah. Ada bukti kuat soal tujuan ini, jadi berhenti dulu sesuai jeda yang kamu pilih. Ini bukan tuduhan ke kamu."}
      </p>

      {(released || upheld) && tx.review_notes && (
        <div className="mt-4 border-t border-console-line pt-4">
          <p className="text-[13px] text-console-ink-2">Alasan peninjau</p>
          <p className="mt-1 break-words">{tx.review_notes}</p>
        </div>
      )}
      {evidence && !released && (
        <div className="mt-4 border-t border-console-line pt-4 text-[13px] text-console-ink-2">
          {/* Setelah ditinjau, ringkasan bukti sama dengan alasan peninjau di atas. */}
          {evidence.extracted_summary !== tx.review_notes && <p className="mb-2 break-words text-[14px] text-console-ink">{evidence.extracted_summary ?? "Ringkasan bukti belum ditulis."}</p>}
          <p className="break-words">
            {String(evidence.source_name ?? evidence.source_doc_id ?? "Sumber tidak dicatat")}. Diputuskan oleh {String(evidence.validated_by ?? "peninjau").toLowerCase()}, berlaku sampai {formatDate(evidence.expires_at)}.
          </p>
        </div>
      )}

      <div className="mt-auto grid gap-2 pt-6">
        {released && <Button variant="consoleSolid" size="lg" disabled={acting} onClick={onResume}>Tetap kirim</Button>}
        <Button variant={released ? "console" : "consoleSolid"} size="lg" disabled={acting} onClick={onCancel}>Batalkan {noun}</Button>
        {done && !released && <Button variant="console" size="lg" disabled={acting} onClick={onResume}>Tetap kirim</Button>}
        {!released && <Button variant="console" size="lg" disabled={acting} onClick={onReview}>{upheld ? "Minta ditinjau lagi" : "Minta peninjauan"}</Button>}
        <button type="button" onClick={onBack} className="min-h-11 rounded-[10px] font-medium text-console-ink-2 transition-colors hover:text-console-ink">Putuskan nanti</button>
      </div>
    </div>
  );
}
