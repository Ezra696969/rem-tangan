"use client";
import { useEffect, useId, useRef } from "react";
import { X } from "lucide-react";
import { cn } from "@/lib/utils";
import { tonePill, toneTile, type Tone } from "@/lib/format";
import type { Transaction } from "@/lib/types";

/* ---------- Wadah ---------- */

export function Panel({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <section className={cn("rounded-2xl border border-line-subtle bg-surface p-4 shadow-card sm:p-6", className)}>
      {children}
    </section>
  );
}

export function PanelHeader({ title, sub, action }: { title: React.ReactNode; sub?: React.ReactNode; action?: React.ReactNode }) {
  return (
    <div className="mb-5 flex flex-wrap items-start justify-between gap-x-4 gap-y-3">
      <div className="min-w-0">
        <h2 className="text-[16px] font-semibold leading-6 tracking-[-0.01em] text-ink">{title}</h2>
        {sub && <p className="mt-0.5 max-w-[65ch] text-[13px] text-ink-2">{sub}</p>}
      </div>
      {action}
    </div>
  );
}

/** Wadah ikon bulat/rounded lembut seperti daftar transaksi & Key Insights referensi. */
export function IconTile({ tone = "neutral", children, className }: { tone?: Tone; children: React.ReactNode; className?: string }) {
  return (
    <span aria-hidden="true" className={cn("grid h-9 w-9 flex-none place-items-center rounded-xl", toneTile[tone], className)}>
      {children}
    </span>
  );
}

/** Kartu angka ringkas tanpa nested border (siap ditaruh di strip hairline). */
export function StatTile({ label, value, hint, tone = "neutral", icon }: {
  label: string; value: React.ReactNode; hint?: React.ReactNode; tone?: Tone; icon?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col justify-between px-4 py-3.5 sm:px-5 sm:py-4">
      <div className="flex items-center justify-between gap-2">
        <span className="text-[12.5px] font-medium text-ink-2">{label}</span>
        {icon && <span className={cn("grid h-7 w-7 flex-none place-items-center rounded-lg", toneTile[tone])}>{icon}</span>}
      </div>
      <div className="mt-1.5 text-[22px] font-bold leading-7 tracking-[-0.02em] text-ink sm:text-[24px]">{value}</div>
      {hint && <p className="mt-0.5 text-[12px] text-ink-3">{hint}</p>}
    </div>
  );
}

/** Bar segmentasi horizontal (seperti Cash Breakdown di referensi). */
export function BreakdownBar({ segments, label }: {
  segments: { key: string; label: string; value: number; barClass: string; dotClass: string }[];
  label: string;
}) {
  const total = segments.reduce((s, x) => s + x.value, 0);
  if (total <= 0) return null;
  return (
    <div aria-label={label}>
      <div className="flex h-2.5 w-full overflow-hidden rounded-full bg-raised">
        {segments.filter(s => s.value > 0).map(s => (
          <span
            key={s.key}
            title={`${s.label}: ${s.value}`}
            style={{ width: `${(s.value / total) * 100}%` }}
            className={cn("h-full transition-[width] duration-300 first:rounded-s-full last:rounded-e-full", s.barClass)}
          />
        ))}
      </div>
      <ul className="mt-3 flex flex-wrap gap-x-5 gap-y-1.5 text-[12px] text-ink-2">
        {segments.map(s => {
          const pct = Math.round((s.value / total) * 100);
          return (
            <li key={s.key} className="inline-flex items-center gap-1.5">
              <span className={cn("h-2 w-2 rounded-full", s.dotClass)} aria-hidden="true" />
              <span>{s.label}</span>
              <span className="font-semibold text-ink">{s.value}</span>
              <span className="text-ink-3">({pct}%)</span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

/** Dialog bawaan browser: fokus terkunci di dalam dan kembali ke tombol asal saat ditutup. */
export function Modal({ title, sub, onClose, children }: { title: React.ReactNode; sub?: React.ReactNode; onClose: () => void; children: React.ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  useEffect(() => {
    const dialog = ref.current;
    const opener = document.activeElement as HTMLElement | null;
    dialog?.showModal();
    return () => { dialog?.close(); if (opener?.isConnected) opener.focus({ preventScroll: true }); };
  }, []);
  return (
    <dialog ref={ref} aria-labelledby={titleId} onCancel={e => { e.preventDefault(); onClose(); }} onMouseDown={e => { if (e.target === ref.current) onClose(); }}
      className="m-auto max-h-[calc(100dvh-32px)] w-[calc(100%-32px)] max-w-lg overflow-y-auto overscroll-contain rounded-2xl border border-line bg-surface p-0 text-ink shadow-card-lg">
      <div className="p-5 sm:p-6">
        <div className="flex items-start justify-between gap-4">
          <div className="min-w-0">
            <h2 id={titleId} className="text-[17px] font-semibold leading-6">{title}</h2>
            {sub && <p className="mt-1 text-[13px] text-ink-2">{sub}</p>}
          </div>
          <button type="button" onClick={onClose} aria-label="Tutup dialog" className="-mr-2 -mt-2 grid h-10 w-10 flex-none place-items-center rounded-xl text-ink-2 transition-colors hover:bg-raised hover:text-ink"><X className="h-[18px] w-[18px]" /></button>
        </div>
        <div className="mt-5">{children}</div>
      </div>
    </dialog>
  );
}

/* ---------- Kontrol ---------- */

const BUTTON = {
  primary: "bg-accent text-on-accent shadow-ctrl hover:bg-accent-hover active:bg-accent-pressed",
  secondary: "border border-line bg-surface text-ink hover:bg-raised",
  soft: "bg-accent-soft text-accent border border-accent-line hover:bg-accent-soft-2",
  danger: "border border-bad-line bg-surface text-bad hover:bg-bad-soft",
  dangerSolid: "bg-bad text-white hover:bg-bad-hover shadow-ctrl",
  link: "px-0 text-accent hover:underline underline-offset-4 active:scale-100",
  quiet: "text-ink-2 hover:bg-raised hover:text-ink",
  consoleSolid: "bg-console-ink text-[#0f1f45] hover:bg-white shadow-ctrl",
  console: "border border-console-line text-console-ink hover:bg-console-2",
} as const;

export function Button({ variant = "secondary", size = "md", className, ...props }: React.ComponentProps<"button"> & { variant?: keyof typeof BUTTON; size?: "sm" | "md" | "lg" }) {
  return (
    <button type="button" {...props}
      className={cn(
        "inline-flex flex-none items-center justify-center gap-2 rounded-xl font-semibold transition-[background-color,color,border-color,transform] duration-150 ease-out active:scale-[0.98] disabled:opacity-50 disabled:active:scale-100",
        size === "sm" ? "min-h-9 px-3 text-[13px]" : size === "lg" ? "min-h-12 px-5 text-[15px]" : "min-h-10 px-4 text-[14px]",
        BUTTON[variant], className,
      )} />
  );
}

export function Segmented<T extends string>({ options, value, onChange, label, className }: {
  options: { value: T; label: React.ReactNode }[]; value: T; onChange: (v: T) => void; label: string; className?: string;
}) {
  return (
    <div role="group" aria-label={label} className={cn("inline-flex max-w-full flex-wrap gap-1 rounded-xl bg-raised p-1", className)}>
      {options.map(o => (
        <button key={o.value || "semua"} type="button" aria-pressed={value === o.value} onClick={() => onChange(o.value)}
          className={cn(
            "min-h-8 flex-1 whitespace-nowrap rounded-lg px-3 text-[13px] font-medium text-ink-2 transition-[background-color,color,box-shadow] duration-150 hover:text-ink",
            value === o.value && "bg-surface font-semibold text-accent shadow-ctrl",
          )}>
          {o.label}
        </button>
      ))}
    </div>
  );
}

export const inputCls = "min-h-11 w-full rounded-xl border border-line bg-surface-tint px-3.5 text-[16px] text-ink placeholder:text-ink-3 transition-colors hover:border-control focus:border-accent focus:bg-surface aria-[invalid=true]:border-bad sm:text-[14px]";

/** Label, kontrol, petunjuk, dan pesan salah yang saling terhubung. */
export function Field({ label, hint, error, children }: {
  label: string; hint?: React.ReactNode; error?: string | null;
  children: (props: { id: string; "aria-describedby"?: string; "aria-invalid"?: boolean }) => React.ReactNode;
}) {
  const id = useId();
  const noteId = `${id}-note`;
  return (
    <div>
      <label htmlFor={id} className="mb-1.5 block text-[13px] font-medium text-ink">{label}</label>
      {children({ id, "aria-describedby": hint || error ? noteId : undefined, "aria-invalid": error ? true : undefined })}
      {(error || hint) && <p id={noteId} className={cn("mt-1.5 text-[12.5px]", error ? "text-bad" : "text-ink-2")}>{error ?? hint}</p>}
    </div>
  );
}

export function AmountField({ value, onChange, error, placeholder }: { value: string; onChange: (digits: string) => void; error?: string; placeholder: string }) {
  return (
    <Field label="Nominal" error={error}>
      {f => (
        <span className="relative block">
          <span className="pointer-events-none absolute start-3.5 top-1/2 -translate-y-1/2 text-[13px] font-semibold text-ink-3" aria-hidden="true">Rp</span>
          <input {...f} name="nominal" inputMode="numeric" autoComplete="off" placeholder={placeholder} className={cn(inputCls, "ps-10 font-semibold")}
            value={value ? Number(value).toLocaleString("id-ID") : ""} onChange={e => onChange(e.target.value.replace(/\D/g, "").replace(/^0+/, "").slice(0, 12))} />
        </span>
      )}
    </Field>
  );
}

/* ---------- Informasi ---------- */

/** Tujuan transfer: nama dan ID untuk merchant QRIS, nomor saja untuk rekening. */
export function TxTarget({ tx }: { tx: Transaction }) {
  const number = <span className="whitespace-nowrap font-mono text-[13px] text-ink-2">{tx.target_account_number}</span>;
  return tx.merchant_name ? <><span className="font-medium text-ink">{tx.merchant_name}</span> {number}</> : <span className="font-mono font-medium text-ink">{tx.target_account_number}</span>;
}

/** Status: pil lembut berwarna + titik + teks (tidak pernah mengandalkan warna saja). */
export function Status({ tone = "neutral", children, className }: { tone?: Tone; children: React.ReactNode; className?: string }) {
  return (
    <span className={cn("inline-flex w-fit items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[12px] font-semibold leading-4", tonePill[tone], className)}>
      <span className="h-1.5 w-1.5 flex-none rounded-full bg-current" aria-hidden="true" />{children}
    </span>
  );
}

/** Kotak informasi lembut berwarna (seperti Key Insights di referensi). */
export function Note({ icon, tone = "neutral", children, className }: { icon?: React.ReactNode; tone?: "neutral" | "bad" | "info" | "hold" | "ok"; children: React.ReactNode; className?: string }) {
  const bg = tone === "bad" ? "border-bad-line bg-bad-soft text-ink" : tone === "info" ? "border-accent-line bg-accent-soft text-ink" : tone === "hold" ? "border-brake-line bg-brake-soft text-ink" : tone === "ok" ? "border-ok-line bg-ok-soft text-ink" : "border-line bg-surface-tint text-ink-2";
  const tile = tone === "bad" ? "bg-surface text-bad" : tone === "info" ? "bg-surface text-accent" : tone === "hold" ? "bg-surface text-brake-ink" : tone === "ok" ? "bg-surface text-ok" : "bg-raised text-ink-2";
  return (
    <div className={cn("flex items-start gap-3 rounded-xl border px-3.5 py-3", bg, className)}>
      {icon && <span className={cn("grid h-8 w-8 flex-none place-items-center rounded-lg shadow-ctrl", tile)}>{icon}</span>}
      <div className="min-w-0 flex-1 text-[13px] leading-5">{children}</div>
    </div>
  );
}

export function EmptyState({ title, children, action }: { title: string; children?: React.ReactNode; action?: React.ReactNode }) {
  return (
    <div className="rounded-xl border border-dashed border-line bg-surface-tint px-4 py-5 text-center sm:px-6">
      <p className="font-semibold text-ink">{title}</p>
      {children && <p className="mx-auto mt-1 max-w-[52ch] text-[13px] text-ink-2">{children}</p>}
      {action && <div className="mt-4 flex justify-center">{action}</div>}
    </div>
  );
}

export function JsonView({ data }: { data: unknown }) {
  return (
    <pre tabIndex={0} className="max-h-64 overflow-auto overscroll-contain rounded-xl border border-line bg-surface-tint p-3 font-mono text-[12px] leading-[18px] text-ink">
      {JSON.stringify(data, null, 2)}
    </pre>
  );
}
