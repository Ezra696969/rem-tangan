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
type Tone = "emerald" | "amber" | "red" | "blue" | "slate";
export function toneClasses(tone: Tone) {
  const map: Record<Tone, string> = {
    emerald: "bg-emerald-50 text-emerald-700 border-emerald-200",
    amber: "bg-amber-50 text-amber-800 border-amber-200",
    red: "bg-red-50 text-red-700 border-red-200",
    blue: "bg-blue-50 text-blue-700 border-blue-200",
    slate: "bg-slate-50 text-slate-600 border-slate-200",
  };
  return map[tone];
}
export const engineLabel: Record<string, string> = { NORMAL: "Normal — bukan jaminan keamanan absolut", BELUM_PASTI: "Belum Pasti", BUKTI_KUAT: "Bukti Kuat — Ditahan", EXPIRED_IGNORED: "Kedaluwarsa Diabaikan" };
export const engineTone: Record<string, Tone> = { NORMAL: "emerald", BELUM_PASTI: "amber", BUKTI_KUAT: "red", EXPIRED_IGNORED: "slate" };
export const evidenceLabel: Record<string, string> = { STRONG_EVIDENCE: "Bukti Kuat", UNCERTAIN: "Belum Pasti", EXPIRED: "Kedaluwarsa", REJECTED: "Ditolak" };
export const evidenceTone: Record<string, Tone> = { STRONG_EVIDENCE: "red", UNCERTAIN: "amber", EXPIRED: "slate", REJECTED: "red" };
export const txTone: Record<string, Tone> = { COMPLETED: "emerald", HELD: "amber", CANCELLED: "slate", UNDER_REVIEW: "blue" };
export const txLabel: Record<string, string> = { COMPLETED: "Selesai", HELD: "Ditahan (Hold)", CANCELLED: "Dibatalkan", UNDER_REVIEW: "Dalam Peninjauan" };
export const reviewTone: Record<string, Tone> = { OPEN: "amber", APPROVED: "emerald", REJECTED: "red", RECHECK_REQUESTED: "blue" };
