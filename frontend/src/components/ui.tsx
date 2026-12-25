import { cn } from "@/lib/utils";
import { toneClasses, type Tone } from "@/lib/format";

/* ---------- Shared SIBUKER primitives ---------- */

export function Card({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <section className={cn("rounded-[16px] border border-[#e6e9f0] bg-white p-5 shadow-[0_1px_2px_rgba(16,24,40,0.04)]", className)}>
      {children}
    </section>
  );
}

export function CardHeader({ title, sub, action }: { title: React.ReactNode; sub?: React.ReactNode; action?: React.ReactNode }) {
  return (
    <div className="mb-4 flex min-h-[34px] items-start gap-3">
      <div className="min-w-0 flex-1">
        <h2 className="text-[16px] font-bold tracking-[-0.01em] text-[#101828]">{title}</h2>
        {sub && <div className="mt-[3px] text-[12.5px] font-medium text-[#8790a2]">{sub}</div>}
      </div>
      {action}
    </div>
  );
}

export function KpiCard({ label, value, unit, meta, meterPercent, className }: {
  label: React.ReactNode; value: React.ReactNode; unit?: string; meta?: React.ReactNode; meterPercent?: number; className?: string;
}) {
  return (
    <div className={cn("flex flex-col rounded-[16px] border border-[#e6e9f0] bg-white px-5 py-[18px] shadow-[0_1px_2px_rgba(16,24,40,0.04)]", className)}>
      <div className="flex items-center gap-2 text-[14px] font-bold text-[#5b6476]">{label}</div>
      <div className="mt-[14px] flex items-baseline gap-2 whitespace-nowrap">
        <span className="text-[27px] font-extrabold leading-none tracking-[-0.03em] text-[#101828]">{value}</span>
        {unit && <span className="text-[14px] font-semibold text-[#8790a2]">{unit}</span>}
      </div>
      <div className="mt-auto flex min-h-[22px] items-center gap-[10px] pt-[14px] text-[12px] font-medium text-[#8790a2]">
        {typeof meterPercent === "number" && (
          <span className="h-2 w-24 flex-none overflow-hidden rounded-full bg-[#eef1f7]" aria-hidden>
            <span className="block h-full rounded-full bg-[#0a66c2]" style={{ width: `${Math.max(0, Math.min(100, meterPercent))}%` }} />
          </span>
        )}
        {meta && <span className="min-w-0 truncate">{meta}</span>}
      </div>
    </div>
  );
}

export function StatusPill({ tone = "neutral", children, className }: { tone?: Tone; children: React.ReactNode; className?: string }) {
  return (
    <span className={cn("inline-flex h-[26px] flex-none items-center gap-1.5 whitespace-nowrap rounded-full px-[10px] text-[12px] font-bold", toneClasses(tone), className)}>
      <span className="h-1.5 w-1.5 flex-none rounded-full bg-current" aria-hidden />
      {children}
    </span>
  );
}

/** Backward-compatible alias (older call sites used Badge + old tone literals). */
export function Badge({ tone = "neutral", children, className }: {
  tone?: Tone | "emerald" | "amber" | "red" | "blue" | "slate"; children: React.ReactNode; className?: string;
}) {
  const map: Record<string, Tone> = { emerald: "ok", amber: "warn", red: "bad", blue: "info", slate: "neutral" };
  const t: Tone = (map[tone] ?? tone) as Tone;
  return <StatusPill tone={t} className={className}>{children}</StatusPill>;
}

export function SegmentedControl<T extends string>({ options, value, onChange, ariaLabel }: {
  options: { value: T; label: React.ReactNode }[]; value: T; onChange: (v: T) => void; ariaLabel?: string;
}) {
  return (
    <div className="inline-flex flex-none flex-wrap gap-[2px] rounded-[11px] border border-[#e6e9f0] bg-[#f7f8fb] p-[3px]" role="group" aria-label={ariaLabel}>
      {options.map(o => (
        <button
          key={o.value || "__all"}
          type="button"
          aria-current={value === o.value ? true : undefined}
          onClick={() => onChange(o.value)}
          className={cn(
            "inline-flex h-[30px] items-center rounded-[8px] px-3 text-[12.5px] font-bold text-[#5b6476] transition-colors hover:text-[#101828]",
            value === o.value && "bg-white text-[#101828] shadow-[0_1px_2px_rgba(16,24,40,0.08),0_0_0_1px_#e6e9f0]",
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function DataTableWrap({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <div className={cn("overflow-x-auto rounded-[12px] border border-[#e6e9f0]", className)}>
      <table className="w-full border-collapse text-[13px]">{children}</table>
    </div>
  );
}
export const thCls = "bg-[#f7f8fb] px-[14px] py-[11px] text-left text-[12px] font-bold whitespace-nowrap text-[#5b6476] border-b border-[#e6e9f0]";
export const tdCls = "px-[14px] py-[10px] align-middle whitespace-nowrap border-b border-[#e6e9f0] last:border-b-0";

export function NoteBox({ icon, children, className }: { icon?: React.ReactNode; children: React.ReactNode; className?: string }) {
  return (
    <div className={cn("flex items-start gap-[10px] rounded-[11px] bg-[#f7f8fb] px-[13px] py-[11px] text-[12.5px] font-medium text-[#5b6476]", className)}>
      {icon && <span className="mt-[1px] flex-none text-[#8790a2]">{icon}</span>}
      <div className="min-w-0">{children}</div>
    </div>
  );
}

export function EmptyState({ icon, children, className }: { icon?: React.ReactNode; children: React.ReactNode; className?: string }) {
  return (
    <div className={cn("grid place-items-center gap-2 px-2 py-10 text-center text-[13px] text-[#8790a2]", className)}>
      {icon && <span className="text-[26px] leading-none">{icon}</span>}
      <div>{children}</div>
    </div>
  );
}
export function Empty({ children }: { children: React.ReactNode }) {
  return <EmptyState>{children}</EmptyState>;
}

/* .list .row divider list (SIBUKER "Perlu ditindak" pattern) */
export function ListRow({ children, className }: { children: React.ReactNode; className?: string }) {
  return <div className={cn("flex items-center gap-3 border-t border-[#e6e9f0] py-3 first:border-t-0 first:pt-[2px]", className)}>{children}</div>;
}

/* ---------- Controls (SIBUKER radii/heights) ---------- */
export const inputCls = "h-[40px] w-full rounded-[11px] border border-[#e6e9f0] bg-white px-3 text-[13px] font-medium text-[#101828] outline-none placeholder:text-[#8790a2] hover:border-[#d7dce5] focus:border-[#0a66c2] focus:ring-[3px] focus:ring-[#eaf2fc] disabled:opacity-50";
export const labelCls = "mb-1.5 block text-[12px] font-bold text-[#5b6476]";
export const btnPrimary = "inline-flex h-[40px] items-center justify-center gap-2 rounded-[11px] bg-[#0a66c2] px-4 text-[13px] font-bold text-white transition-colors hover:bg-[#08559f] disabled:opacity-50";
export const btnGhost = "inline-flex h-[40px] items-center justify-center gap-2 rounded-[11px] border border-[#e6e9f0] bg-white px-3 text-[12.5px] font-semibold text-[#5b6476] transition-colors hover:bg-[#f7f8fb] hover:text-[#101828] disabled:opacity-50";
export const btnAmber = "inline-flex h-[40px] items-center justify-center gap-2 rounded-[11px] border border-[#c6dcf5] bg-[#eaf2fc] px-4 text-[13px] font-bold text-[#0a66c2] transition-colors hover:bg-[#c6dcf5] disabled:opacity-50";
export const cardCls = "rounded-[16px] border border-[#e6e9f0] bg-white shadow-[0_1px_2px_rgba(16,24,40,0.04)]";

export const modalOverlayCls = "fixed inset-0 z-50 flex items-center justify-center bg-[#101828]/40 p-4";
export const modalPanelCls = "w-full rounded-[16px] bg-white p-6 shadow-[0_12px_32px_rgba(16,24,40,0.12),0_0_0_1px_rgba(16,24,40,0.05)]";

export function JsonView({ data }: { data: unknown }) {
  return (
    <pre className="max-h-64 overflow-auto rounded-[11px] border border-[#e6e9f0] bg-[#f7f8fb] p-3 font-mono text-[11px] leading-relaxed text-[#101828]">
      {JSON.stringify(data, null, 2)}
    </pre>
  );
}
