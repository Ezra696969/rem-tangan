import type { Transaction } from "./types";

export function formatIDR(n: number) {
  return new Intl.NumberFormat("id-ID", { style: "currency", currency: "IDR", maximumFractionDigits: 0 }).format(n);
}
export function formatDateTime(iso: string | null | undefined, seconds = false) {
  if (!iso) return "tidak ada";
  const d = new Date(iso);
  if (isNaN(d.getTime())) return iso;
  return new Intl.DateTimeFormat("id-ID", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", second: seconds ? "2-digit" : undefined }).format(d);
}
export function formatDate(iso: string | null | undefined) {
  if (!iso) return "tidak ada batas";
  return new Intl.DateTimeFormat("id-ID", { day: "numeric", month: "long", year: "numeric" }).format(new Date(iso));
}
/** 14 -> "0:14", 3725 -> "1:02:05" */
export function formatClock(ms: number) {
  const s = Math.max(0, Math.ceil(ms / 1000));
  const two = (n: number) => String(n).padStart(2, "0");
  const h = Math.floor(s / 3600);
  return h ? `${h}:${two(Math.floor((s % 3600) / 60))}:${two(s % 60)}` : `${Math.floor(s / 60)}:${two(s % 60)}`;
}
export function formatDelay(s: number) {
  if (s < 60) return `${s} detik`;
  if (s < 3600) return `${Math.round(s / 60)} menit`;
  return `${Math.round(s / 3600)} jam`;
}
/** `hold` khusus untuk transfer yang sedang ditahan. */
export type Tone = "ok" | "hold" | "wait" | "bad" | "info" | "neutral";
export const toneText: Record<Tone, string> = {
  ok: "text-ok",
  hold: "text-brake-ink",
  wait: "text-accent",
  bad: "text-bad",
  info: "text-info",
  neutral: "text-ink-3",
};
export const tonePill: Record<Tone, string> = {
  ok: "bg-ok-soft text-ok border-ok-line",
  hold: "bg-brake-soft text-brake-ink border-brake-line",
  wait: "bg-accent-soft text-accent border-accent-line",
  bad: "bg-bad-soft text-bad border-bad-line",
  info: "bg-info-soft text-info border-info-line",
  neutral: "bg-raised text-ink-2 border-line",
};
export const toneTile: Record<Tone, string> = {
  ok: "bg-ok-soft text-ok",
  hold: "bg-brake-soft text-brake-ink",
  wait: "bg-accent-soft text-accent",
  bad: "bg-bad-soft text-bad",
  info: "bg-info-soft text-info",
  neutral: "bg-raised text-ink-2",
};

// "Tidak ada bukti" sengaja tidak hijau: itu bukan jaminan aman.
export const engineLabel: Record<string, string> = { NORMAL: "Tidak ada bukti", BELUM_PASTI: "Bukti belum pasti", BUKTI_KUAT: "Bukti kuat", EXPIRED_IGNORED: "Bukti kedaluwarsa" };
export const evidenceLabel: Record<string, string> = { STRONG_EVIDENCE: "Bukti kuat", UNCERTAIN: "Belum pasti", EXPIRED: "Kedaluwarsa", REJECTED: "Ditolak" };
export const evidenceTone: Record<string, Tone> = { STRONG_EVIDENCE: "bad", UNCERTAIN: "wait", EXPIRED: "neutral", REJECTED: "neutral" };
export const txTone: Record<string, Tone> = { COMPLETED: "ok", HELD: "hold", CANCELLED: "neutral", UNDER_REVIEW: "info" };
export const txLabel: Record<string, string> = { COMPLETED: "Terkirim", HELD: "Ditahan", CANCELLED: "Dibatalkan", UNDER_REVIEW: "Sedang ditinjau" };
/** Peninjau menolak buktinya: uangnya belum berpindah, tapi pengguna boleh langsung melanjutkan. */
export const isReleased = (t: Transaction) => t.status === "HELD" && t.review_status === "REJECTED";
export const txState = (t: Transaction): { tone: Tone; label: string } =>
  isReleased(t) ? { tone: "wait", label: "Boleh dilanjutkan" } : { tone: txTone[t.status], label: txLabel[t.status] };
/** Kabar peninjauan untuk pengguna. Kosong kalau transfernya tidak sedang atau belum pernah ditinjau. */
export function reviewNews(t: Transaction): string | null {
  if (t.status === "UNDER_REVIEW") return "Menunggu keputusan peninjau. Sementara ini hanya bisa dibatalkan.";
  if (t.status !== "HELD" || !t.review_notes) return null;
  return `${t.review_status === "REJECTED" ? "Peninjau menolak buktinya, jadi kamu boleh melanjutkan." : "Peninjau menilai buktinya tetap kuat, jadi jedanya tetap berlaku."} Alasannya: ${t.review_notes}`;
}
export const reviewTone: Record<string, Tone> = { OPEN: "wait", APPROVED: "ok", REJECTED: "neutral", RECHECK_REQUESTED: "info" };
export const reviewLabel: Record<string, string> = { OPEN: "Menunggu", APPROVED: "Disetujui", REJECTED: "Ditolak", RECHECK_REQUESTED: "Dicek ulang" };
export const verdictLabel: Record<string, string> = { LIKELY_DEPOSIT: "Diduga penampung deposit", UNCLEAR: "Belum jelas", NO_EVIDENCE: "Tidak ada bukti" };
export const verdictTone: Record<string, Tone> = { LIKELY_DEPOSIT: "bad", UNCLEAR: "wait", NO_EVIDENCE: "neutral" };
export const destinationLabel: Record<string, string> = { BANK_ACCOUNT: "Rekening bank", QRIS_MERCHANT: "Merchant QRIS" };
export const actorLabel: Record<string, string> = { USER: "Pengguna", AI_AGENT: "AI", ENGINE: "Sistem transfer", REVIEWER: "Peninjau" };
