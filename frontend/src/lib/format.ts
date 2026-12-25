export function formatIDR(n: number) {
  return new Intl.NumberFormat("id-ID", { style: "currency", currency: "IDR", maximumFractionDigits: 0 }).format(n);
}
export function formatDateTime(iso: string | null | undefined) {
  if (!iso) return "—";
  const d = new Date(iso);
  if (isNaN(d.getTime())) return iso;
  return new Intl.DateTimeFormat("id-ID", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", second: "2-digit" }).format(d);
}
export function formatCountdown(ms: number) {
  if (ms <= 0) return "berakhir";
  const s = Math.ceil(ms / 1000);
  if (s < 60) return `${s} detik`;
  if (s < 3600) return `${Math.floor(s / 60)} mnt ${s % 60} dtk`;
  if (s < 86400) return `${Math.floor(s / 3600)} jam ${Math.floor((s % 3600) / 60)} mnt`;
  return `${Math.floor(s / 86400)} hari ${Math.floor((s % 86400) / 3600)} jam`;
}
/** SIBUKER semantic tones: dot + word on a soft tint, no borders. */
export type Tone = "ok" | "warn" | "bad" | "info" | "neutral";
export function toneClasses(tone: Tone) {
  const map: Record<Tone, string> = {
    ok: "bg-[#e6f6ee] text-[#0f9a5a]",
    warn: "bg-[#fef3df] text-[#b86e00]",
    bad: "bg-[#fdecea] text-[#d23a2e]",
    info: "bg-[#eaf2fc] text-[#0a66c2]",
    neutral: "bg-[#eef1f6] text-[#5b6476]",
  };
  return map[tone];
}
export const engineLabel: Record<string, string> = { NORMAL: "Normal — bukan jaminan keamanan absolut", BELUM_PASTI: "Belum Pasti", BUKTI_KUAT: "Bukti Kuat — Ditahan", EXPIRED_IGNORED: "Kedaluwarsa Diabaikan" };
export const engineTone: Record<string, Tone> = { NORMAL: "ok", BELUM_PASTI: "warn", BUKTI_KUAT: "bad", EXPIRED_IGNORED: "neutral" };
export const evidenceLabel: Record<string, string> = { STRONG_EVIDENCE: "Bukti Kuat", UNCERTAIN: "Belum Pasti", EXPIRED: "Kedaluwarsa", REJECTED: "Ditolak" };
export const evidenceTone: Record<string, Tone> = { STRONG_EVIDENCE: "bad", UNCERTAIN: "warn", EXPIRED: "neutral", REJECTED: "bad" };
export const txTone: Record<string, Tone> = { COMPLETED: "ok", HELD: "warn", CANCELLED: "neutral", UNDER_REVIEW: "info" };
export const txLabel: Record<string, string> = { COMPLETED: "Selesai", HELD: "Ditahan (Hold)", CANCELLED: "Dibatalkan", UNDER_REVIEW: "Dalam Peninjauan" };
export const reviewTone: Record<string, Tone> = { OPEN: "warn", APPROVED: "ok", REJECTED: "bad", RECHECK_REQUESTED: "info" };
