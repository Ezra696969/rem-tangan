"use client";
import { Shield, RotateCcw, Database, Bot, User, UserCheck, Crown } from "lucide-react";
import type { Health, Role } from "@/lib/types";
import { cn } from "@/lib/utils";

const roles: { v: Role; label: string; icon: React.ReactNode; hint: string }[] = [
  { v: "END_USER", label: "End-User", icon: <User className="h-3.5 w-3.5" />, hint: "Pengirim — tidak bisa mengubah bukti/reviews" },
  { v: "REVIEWER", label: "Reviewer", icon: <UserCheck className="h-3.5 w-3.5" />, hint: "HITL — bisa koreksi bukti & resolve review" },
  { v: "ADMIN", label: "Admin", icon: <Crown className="h-3.5 w-3.5" />, hint: "Reviewer + governance penuh (demo)" },
];
export default function Header({ health, role, onRole, onReset, resetting, backendOk }: {
  health: Health | null; role: Role; onRole: (r: Role) => void; onReset: () => void; resetting: boolean; backendOk: boolean;
}) {
  const active = roles.find(r => r.v === role)!;
  return (
    <header className="sticky top-0 z-40 border-b border-[#E2E8F0] bg-white/90 backdrop-blur">
      <div className="mx-auto flex max-w-7xl flex-wrap items-center gap-3 px-4 py-3">
        <div className="flex items-center gap-2.5">
          <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#0F766E] text-white"><Shield className="h-5 w-5" /></span>
          <div>
            <div className="text-base font-extrabold tracking-tight text-[#0F172A]">REM&nbsp;TANGAN</div>
            <div className="text-[11px] text-slate-500 -mt-0.5">Transfer dijeda oleh bukti — bukan tebakan AI</div>
          </div>
        </div>
        <div className="ml-2 flex flex-wrap items-center gap-2">
          <span className={cn("inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-semibold", backendOk ? "border-emerald-200 bg-emerald-50 text-emerald-700" : "border-red-200 bg-red-50 text-red-700")} title="GET /api/health">
            <Database className="h-3.5 w-3.5" /> Backend/DB: {backendOk ? `${health?.db_backend ?? "terhubung"}` : "tidak terhubung"}
          </span>
          <span className="inline-flex items-center gap-1.5 rounded-full border border-blue-200 bg-blue-50 px-2.5 py-1 text-[11px] font-semibold text-blue-700" title="capabilities.ai_mode">
            <Bot className="h-3.5 w-3.5" /> AI Mode: {health?.ai_mode === "gemini" ? `Gemini (${health.model})` : "Lokal (demo state-machine)"}
          </span>
        </div>
        <div className="ml-auto flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1 rounded-xl border border-[#E2E8F0] bg-[#F6F8FB] p-1" role="tablist" aria-label="Role Switcher (X-Demo-Role)">
            {roles.map(r => (
              <button key={r.v} onClick={() => onRole(r.v)} title={`${r.v} — ${r.hint}`}
                className={cn("inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold", role === r.v ? "bg-[#0F766E] text-white shadow-sm" : "text-slate-600 hover:bg-white")}>
                {r.icon}{r.label}
              </button>
            ))}
          </div>
          <button onClick={onReset} disabled={resetting} className="inline-flex items-center gap-1.5 rounded-lg border border-[#E2E8F0] bg-white px-3 py-2 text-xs font-semibold hover:bg-slate-50 disabled:opacity-50">
            <RotateCcw className={cn("h-3.5 w-3.5", resetting && "animate-spin")} /> Reset Demo
          </button>
        </div>
      </div>
      <div className="border-t border-slate-100 bg-teal-50/60 px-4 py-1.5 text-center text-[11px] text-teal-900">
        <strong>Pemisahan peran (demo):</strong> <span className="font-semibold">{active.v}</span> dikirim sebagai header <code className="rounded bg-white px-1">X-Demo-Role</code> — {active.hint}.
        Endpoint governance (PATCH/DELETE evidence, resolve review) mengembalikan <code>403</code> untuk END_USER. Tanpa login wall agar juri bisa mencoba semua alur.
      </div>
    </header>
  );
}
