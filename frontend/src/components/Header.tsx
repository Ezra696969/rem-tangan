"use client";
import { RotateCcw } from "lucide-react";
import type { Health, Role } from "@/lib/types";
import { cn } from "@/lib/utils";
import { SegmentedControl, StatusPill } from "./ui";
import { ROLE_META } from "./Sidebar";

/** Sticky top bar (SIBUKER `.top`): dynamic page title + live status pills + role switcher + reset. */
export default function Header({ title, subtitle, health, role, onRole, onReset, resetting, backendOk }: {
  title: string; subtitle: string; health: Health | null; role: Role; onRole: (r: Role) => void; onReset: () => void; resetting: boolean; backendOk: boolean;
}) {
  const active = ROLE_META[role];
  return (
    <header className="sticky top-0 z-30 flex min-h-[76px] flex-wrap items-center gap-3 border-b border-[#e6e9f0] bg-white px-4 py-3 sm:px-7">
      <div className="min-w-0">
        <h1 className="text-[20px] font-bold leading-[1.2] tracking-[-0.02em] text-[#101828]">{title}</h1>
        <div className="mt-[2px] text-[12.5px] font-medium text-[#8790a2]">{subtitle}</div>
      </div>
      <span className="flex-1" />

      <StatusPill tone={backendOk ? "ok" : "bad"} className="hidden md:inline-flex" >
        <span title="GET /api/health">Backend/DB: {backendOk ? (health?.db_backend ?? "terhubung") : "tidak terhubung"}</span>
      </StatusPill>
      <StatusPill tone="info" className="hidden lg:inline-flex">
        <span title="capabilities.ai_mode">AI Mode: {health?.ai_mode === "gemini" ? `Gemini (${health.model})` : "Lokal (demo)"}</span>
      </StatusPill>

      <span className="sr-only" aria-live="polite">
        Peran demo aktif {role}: {active.hint}. Header X-Demo-Role. Endpoint governance mengembalikan 403 untuk END_USER.
      </span>

      <SegmentedControl<Role>
        ariaLabel="Role Switcher (X-Demo-Role)"
        value={role}
        onChange={onRole}
        options={(Object.keys(ROLE_META) as Role[]).map(r => ({ value: r, label: <span title={`${r} — ${ROLE_META[r].hint}`}>{ROLE_META[r].label}</span> }))}
      />

      <button onClick={onReset} disabled={resetting} title="Reset demo: saldo, bukti & antrean di-seed ulang"
        className="inline-flex h-[40px] flex-none items-center gap-1.5 whitespace-nowrap rounded-[11px] border border-[#e6e9f0] bg-white px-3 text-[12.5px] font-semibold text-[#5b6476] transition-colors hover:bg-[#f7f8fb] hover:text-[#101828] disabled:opacity-50">
        <RotateCcw className={cn("h-3.5 w-3.5", resetting && "animate-spin")} /> Reset Demo
      </button>
    </header>
  );
}
