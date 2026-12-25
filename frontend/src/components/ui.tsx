import { cn } from "@/lib/utils";
import { toneClasses } from "@/lib/format";
export function Badge({ tone = "slate", children, className }: { tone?: "emerald"|"amber"|"red"|"blue"|"slate"; children: React.ReactNode; className?: string }) {
  return <span className={cn("inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-semibold", toneClasses(tone), className)}>{children}</span>;
}
export const inputCls = "w-full rounded-lg border border-[#E2E8F0] bg-white px-3 py-2 text-sm outline-none focus:border-[#0F766E] focus:ring-2 focus:ring-teal-100";
export const labelCls = "block text-xs font-semibold text-slate-600 mb-1";
export const btnPrimary = "inline-flex items-center justify-center gap-2 rounded-lg bg-[#0F766E] px-4 py-2 text-sm font-semibold text-white hover:bg-[#115E59] disabled:opacity-50";
export const btnGhost = "inline-flex items-center justify-center gap-2 rounded-lg border border-[#E2E8F0] bg-white px-3 py-2 text-sm font-medium hover:bg-slate-50 disabled:opacity-50";
export const btnAmber = "inline-flex items-center justify-center gap-2 rounded-lg bg-[#B45309] px-4 py-2 text-sm font-semibold text-white hover:bg-[#92400E] disabled:opacity-50";
export const cardCls = "rounded-2xl border border-[#E2E8F0] bg-white shadow-[0_1px_2px_rgba(15,23,42,0.04)]";
export function JsonView({ data }: { data: unknown }) {
  return <pre className="max-h-64 overflow-auto rounded-lg bg-slate-900 p-3 text-[11px] leading-relaxed text-slate-100">{JSON.stringify(data, null, 2)}</pre>;
}
export function Empty({ children }: { children: React.ReactNode }) {
  return <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50 p-6 text-center text-sm text-slate-500">{children}</div>;
}
