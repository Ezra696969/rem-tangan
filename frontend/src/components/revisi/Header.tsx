"use client";
import { useState } from "react";
import { LogOut, Moon, RotateCcw, Sun } from "lucide-react";
import type { User } from "@/lib/types";
import { roleLabel } from "@/lib/format";
import { cn } from "@/lib/utils";
import { Button, Modal } from "./ui";

export default function Header({ title, subtitle, narrow, onShowGuide, user, onLogout, onReset, resetting, theme, onToggleTheme, headingRef }: {
  title: string; subtitle?: string; narrow: boolean;
  /** Hanya terisi kalau layarnya punya panduan dan sedang tertutup. */
  onShowGuide?: () => void;
  user: User; onLogout: () => void;
  onReset: () => Promise<void>; resetting: boolean;
  theme: "light" | "dark"; onToggleTheme: () => void;
  headingRef: React.Ref<HTMLHeadingElement>;
}) {
  const [confirming, setConfirming] = useState(false);
  return (
    <header className="border-b border-line bg-page md:sticky md:top-[var(--bar-h)] md:z-20">
      <div className={cn("mx-auto flex w-full flex-wrap items-center gap-x-5 gap-y-3 px-4 py-3 sm:px-8", narrow ? "max-w-[1080px]" : "max-w-[1360px]")}>
        <div className="flex min-w-0 flex-1 basis-56 items-center justify-between gap-4">
          <div className="min-w-0">
            <h1 ref={headingRef} tabIndex={-1} className="font-display text-[30px] leading-9 text-ink">{title}</h1>
            {subtitle && <p className="text-[14px] text-ink-2">{subtitle}</p>}
          </div>
          {onShowGuide && <Button id="cara-kerja" variant="link" onClick={onShowGuide} className="text-[13.5px]">Cara kerja</Button>}
        </div>
        <div className="flex w-full items-center gap-2 sm:w-auto sm:flex-none sm:gap-2.5">
          <p className="me-1 min-w-0 flex-1 text-[13px] leading-[1.35] text-ink-2 sm:text-end">
            <span className="block truncate font-bold text-ink">{user.name}</span>
            {roleLabel(user.role)}
          </p>
          <button
            type="button"
            onClick={onToggleTheme}
            aria-label={theme === "dark" ? "Ganti ke mode terang" : "Ganti ke mode gelap"}
            title={theme === "dark" ? "Mode terang" : "Mode gelap"}
            className="grid h-10 w-10 flex-none place-items-center rounded-lg border-[1.5px] border-ink bg-surface text-ink transition-colors hover:bg-raised"
          >
            {theme === "dark" ? <Sun className="h-[18px] w-[18px]" /> : <Moon className="h-[18px] w-[18px]" />}
          </button>
          <Button variant="secondary" onClick={() => setConfirming(true)} disabled={resetting} aria-label="Reset demo" className="px-3">
            <RotateCcw className="h-4 w-4" /><span className="hidden sm:inline">Reset demo</span>
          </Button>
          <Button variant="secondary" onClick={onLogout} aria-label="Keluar" className="px-3">
            <LogOut className="h-4 w-4" /><span className="hidden sm:inline">Keluar</span>
          </Button>
        </div>
      </div>
      {confirming && (
        <Modal title="Reset demo?" onClose={() => setConfirming(false)}>
          <p className="text-[13.5px] text-ink-2">Semua transfer, keputusan peninjau, dan usulan AI selama demo akan dihapus. Saldo tiap akun kembali ke awal.</p>
          <div className="mt-6 flex flex-wrap gap-3">
            <Button variant="dangerSolid" disabled={resetting} onClick={async () => { await onReset(); setConfirming(false); }}>{resetting ? "Mereset…" : "Reset demo"}</Button>
            <Button onClick={() => setConfirming(false)}>Batal</Button>
          </div>
        </Modal>
      )}
    </header>
  );
}
