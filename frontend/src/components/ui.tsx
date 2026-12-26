"use client";
import { useEffect, useId, useRef } from "react";
import { X } from "lucide-react";
import { cn } from "@/lib/utils";
import { toneText, type Tone } from "@/lib/format";
import type { Transaction } from "@/lib/types";

/* ---------- Wadah ---------- */

export function Panel({ children, className }: { children: React.ReactNode; className?: string }) {
  return <section className={cn("rounded-2xl border border-line bg-surface p-4 sm:p-6", className)}>{children}</section>;
}

export function PanelHeader({ title, sub, action }: { title: React.ReactNode; sub?: React.ReactNode; action?: React.ReactNode }) {
  return (
    <div className="mb-5 flex flex-wrap items-start justify-between gap-x-4 gap-y-3">
      <div className="min-w-0">
        <h2 className="text-[17px] font-semibold leading-6 text-ink">{title}</h2>
        {sub && <p className="mt-1 max-w-[65ch] text-ink-2">{sub}</p>}
      </div>
      {action}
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
      className="m-auto max-h-[calc(100dvh-32px)] w-[calc(100%-32px)] max-w-lg overflow-y-auto overscroll-contain rounded-[20px] bg-surface p-0 text-ink shadow-[0_8px_24px_rgb(0_0_0/0.12)]">
      <div className="p-5 sm:p-6">
        <div className="flex items-start justify-between gap-4">
          <div className="min-w-0">
            <h2 id={titleId} className="text-[17px] font-semibold leading-6">{title}</h2>
            {sub && <p className="mt-1 text-ink-2">{sub}</p>}
          </div>
          <button type="button" onClick={onClose} aria-label="Tutup dialog" className="-mr-2 -mt-2 grid h-10 w-10 flex-none place-items-center rounded-lg text-ink-2 transition-colors hover:bg-raised hover:text-ink"><X className="h-[18px] w-[18px]" /></button>
        </div>
        <div className="mt-5">{children}</div>
      </div>
    </dialog>
  );
}

/* ---------- Kontrol ---------- */

const BUTTON = {
  primary: "bg-ink text-white hover:bg-ink-hover",
  secondary: "border border-line bg-surface text-ink hover:bg-raised",
  danger: "border border-line bg-surface text-bad hover:bg-bad-soft",
  dangerSolid: "bg-bad text-white hover:bg-bad-hover",
  quiet: "text-ink-2 hover:bg-raised hover:text-ink",
  consoleSolid: "bg-console-ink text-ink hover:bg-white",
  console: "border border-console-line text-console-ink hover:bg-console-2",
} as const;

export function Button({ variant = "secondary", size = "md", className, ...props }: React.ComponentProps<"button"> & { variant?: keyof typeof BUTTON; size?: "sm" | "md" | "lg" }) {
  return (
    <button type="button" {...props}
      className={cn(
        "inline-flex flex-none items-center justify-center gap-2 rounded-[10px] font-medium transition-[background-color,color,scale] duration-150 ease-out active:scale-[0.98] disabled:opacity-50 disabled:active:scale-100",
        size === "sm" ? "min-h-9 px-3 text-[13px]" : size === "lg" ? "min-h-12 px-5 text-[15px]" : "min-h-10 px-4",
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
          className={cn("min-h-8 flex-1 whitespace-nowrap rounded-lg px-3 text-[13px] font-medium text-ink-2 transition-colors duration-150 hover:text-ink", value === o.value && "bg-surface text-ink shadow-[0_1px_2px_rgb(0_0_0/0.08)]")}>
          {o.label}
        </button>
      ))}
    </div>
  );
}

export const inputCls = "min-h-11 w-full rounded-[10px] border border-control bg-surface px-3 text-[16px] text-ink placeholder:text-ink-3 aria-[invalid=true]:border-bad sm:text-[14px]";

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
      {(error || hint) && <p id={noteId} className={cn("mt-1.5 text-[13px]", error ? "text-bad" : "text-ink-2")}>{error ?? hint}</p>}
    </div>
  );
}

export function AmountField({ value, onChange, error, placeholder }: { value: string; onChange: (digits: string) => void; error?: string; placeholder: string }) {
  return (
    <Field label="Nominal" error={error}>
      {f => (
        <span className="relative block">
          <span className="pointer-events-none absolute start-3 top-1/2 -translate-y-1/2 text-ink-3" aria-hidden="true">Rp</span>
          <input {...f} name="nominal" inputMode="numeric" autoComplete="off" placeholder={placeholder} className={cn(inputCls, "ps-10")}
            value={value ? Number(value).toLocaleString("id-ID") : ""} onChange={e => onChange(e.target.value.replace(/\D/g, "").replace(/^0+/, "").slice(0, 12))} />
        </span>
      )}
    </Field>
  );
}

/* ---------- Informasi ---------- */

/** Tujuan transfer: nama dan ID untuk merchant QRIS, nomor saja untuk rekening. */
export function TxTarget({ tx }: { tx: Transaction }) {
  const number = <span className="whitespace-nowrap font-mono text-[13px]">{tx.target_account_number}</span>;
  return tx.merchant_name ? <>{tx.merchant_name} {number}</> : number;
}

/** Status: titik kecil dan kata. Tanpa kotak warna, supaya isinya yang menonjol. */
export function Status({ tone = "neutral", children, className }: { tone?: Tone; children: React.ReactNode; className?: string }) {
  return (
    <span className={cn("inline-flex items-baseline gap-1.5 text-[13px] font-medium", toneText[tone], className)}>
      <span className="h-1.5 w-1.5 flex-none -translate-y-0.5 rounded-full bg-current" aria-hidden="true" />{children}
    </span>
  );
}

export function Note({ icon, tone = "neutral", children, className }: { icon?: React.ReactNode; tone?: "neutral" | "bad"; children: React.ReactNode; className?: string }) {
  return (
    <div className={cn("flex items-start gap-3 rounded-xl px-4 py-3 text-ink-2", tone === "bad" ? "bg-bad-soft text-ink" : "bg-raised", className)}>
      {icon && <span className={cn("mt-0.5 flex-none", tone === "bad" ? "text-bad" : "text-ink-3")}>{icon}</span>}
      <div className="min-w-0 flex-1">{children}</div>
    </div>
  );
}

export function EmptyState({ title, children, action }: { title: string; children?: React.ReactNode; action?: React.ReactNode }) {
  return (
    <div className="pb-2">
      <p className="font-medium text-ink">{title}</p>
      {children && <p className="mt-1 max-w-[55ch] text-ink-2">{children}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

export function JsonView({ data }: { data: unknown }) {
  return (
    <pre tabIndex={0} className="max-h-64 overflow-auto overscroll-contain rounded-lg bg-raised p-3 font-mono text-[12px] leading-[18px] text-ink">
      {JSON.stringify(data, null, 2)}
    </pre>
  );
}
