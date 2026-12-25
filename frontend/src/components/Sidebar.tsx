"use client";
import { Shield, PanelLeftClose, PanelLeftOpen, Wallet, ClipboardCheck, Bot, ScrollText, User, UserCheck, Crown } from "lucide-react";
import type { Role } from "@/lib/types";
import { cn } from "@/lib/utils";

export type TabId = "mobile" | "reviewer" | "agent" | "audit";

export const ROLE_META: Record<Role, { label: string; name: string; initials: string; hint: string }> = {
  END_USER: { label: "End-User", name: "Budi Santoso", initials: "BS", hint: "Pengirim — tidak bisa mengubah bukti/reviews" },
  REVIEWER: { label: "Reviewer", name: "Rani Verifikator", initials: "RV", hint: "HITL — bisa koreksi bukti & resolve review" },
  ADMIN: { label: "Admin", name: "Admin Demo", initials: "AD", hint: "Reviewer + governance penuh (demo)" },
};
const ROLE_ICONS: Record<Role, React.ReactNode> = {
  END_USER: <User className="h-4 w-4" />,
  REVIEWER: <UserCheck className="h-4 w-4" />,
  ADMIN: <Crown className="h-4 w-4" />,
};

const GROUPS: { title: string; items: { id: TabId; label: string; icon: React.ReactNode }[] }[] = [
  {
    title: "Operasional",
    items: [
      { id: "mobile", label: "Mobile Banking", icon: <Wallet className="h-[17px] w-[17px]" /> },
      { id: "reviewer", label: "Antrean Peninjauan", icon: <ClipboardCheck className="h-[17px] w-[17px]" /> },
    ],
  },
  {
    title: "Kecerdasan & Audit",
    items: [
      { id: "agent", label: "AI Evidence Agent", icon: <Bot className="h-[17px] w-[17px]" /> },
      { id: "audit", label: "Audit Log & Arsitektur", icon: <ScrollText className="h-[17px] w-[17px]" /> },
    ],
  },
];

export default function Sidebar({ tab, onTab, collapsed, onToggleCollapse, role, onRole, pendingCount, userName }: {
  tab: TabId; onTab: (t: TabId) => void; collapsed: boolean; onToggleCollapse: () => void;
  role: Role; onRole: (r: Role) => void; pendingCount: number; userName?: string | null;
}) {
  const meta = ROLE_META[role];
  const displayName = userName?.trim() ? userName : meta.name;
  const initials = (userName?.trim() ? userName.trim().split(/\s+/).filter(Boolean).slice(0, 2).map(w => w[0]!.toUpperCase()).join("") : meta.initials) || meta.initials;

  return (
    <aside className="sticky top-0 flex h-[100dvh] flex-col overflow-hidden border-r border-[#e6e9f0] bg-white px-4 pb-4 pt-[22px]" aria-label="Navigasi panel">
      {/* Brand */}
      <div className={cn("flex items-center gap-[11px] px-1.5 pb-[18px]", collapsed && "flex-col px-0")}>
        <span className="grid h-9 w-9 flex-none place-items-center rounded-[11px] bg-[#eaf2fc] text-[#0a66c2]">
          <Shield className="h-5 w-5" />
        </span>
        {!collapsed && (
          <>
            <span className="min-w-0 whitespace-nowrap">
              <b className="block text-[15.5px] font-extrabold leading-[1.15] tracking-[-0.02em] text-[#101828]">REM TANGAN</b>
              <span className="text-[12px] font-medium text-[#8790a2]">Perlindungan sukarela</span>
            </span>
            <button type="button" onClick={onToggleCollapse} aria-label="Ciutkan sidebar" aria-expanded={!collapsed} title="Ciutkan sidebar"
              className="ml-auto grid h-[30px] w-[30px] flex-none place-items-center rounded-[8px] text-[#8790a2] transition-colors hover:bg-[#f7f8fb] hover:text-[#101828]">
              <PanelLeftClose className="h-4 w-4" />
            </button>
          </>
        )}
        {collapsed && (
          <button type="button" onClick={onToggleCollapse} aria-label="Lebarkan sidebar" aria-expanded={false} title="Lebarkan sidebar"
            className="grid h-[30px] w-[30px] place-items-center rounded-[8px] text-[#8790a2] transition-colors hover:bg-[#f7f8fb] hover:text-[#101828]">
            <PanelLeftOpen className="h-4 w-4" />
          </button>
        )}
      </div>

      {/* Nav */}
      <nav className="-mx-1.5 flex flex-1 flex-col gap-[2px] overflow-x-hidden overflow-y-auto px-1.5" aria-label="Menu utama">
        {GROUPS.map((g, gi) => (
          <div key={g.title} className="flex flex-col gap-[2px]">
            <div className={cn("flex h-[30px] items-center px-[10px] text-[12px] font-semibold text-[#8790a2] whitespace-nowrap", gi > 0 && "mt-3", collapsed && "mt-2 h-3")}>
              {!collapsed && <span>{g.title}</span>}
            </div>
            {g.items.map(item => {
              const active = tab === item.id;
              const showCount = item.id === "reviewer" && pendingCount > 0;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onTab(item.id)}
                  title={item.label}
                  aria-current={active ? "page" : undefined}
                  className={cn(
                    "flex min-h-[40px] w-full items-center gap-3 whitespace-nowrap rounded-[10px] border-0 bg-transparent px-3 py-2 text-left text-[13.5px] font-semibold leading-[1.3] text-[#5b6476] transition-colors hover:bg-[#f7f8fb] hover:text-[#101828]",
                    active && "bg-[#eaf2fc] font-semibold text-[#0a66c2] hover:bg-[#eaf2fc] hover:text-[#0a66c2]",
                    collapsed && "justify-center px-0",
                  )}
                >
                  <span className="relative flex flex-none items-center">
                    {item.icon}
                    {showCount && collapsed && <span className="absolute -right-2 -top-2 h-2 w-2 rounded-full bg-[#b86e00]" aria-hidden />}
                  </span>
                  {!collapsed && <span className="min-w-0 flex-1 overflow-hidden text-ellipsis">{item.label}</span>}
                  {!collapsed && showCount && (
                    <span className="inline-flex h-[20px] min-w-[20px] flex-none items-center justify-center rounded-full bg-[#fef3df] px-1.5 text-[11px] font-bold text-[#b86e00]" title={`${pendingCount} menunggu tinjauan`}>
                      {pendingCount > 99 ? "99+" : pendingCount}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        ))}
      </nav>

      {/* Footer: identity + role switcher */}
      <div className="mt-[10px] grid gap-1.5 border-t border-[#e6e9f0] pt-[14px]">
        <div className={cn("flex items-center gap-[10px] px-1.5 py-[2px]", collapsed && "justify-center px-0")} title={collapsed ? `${displayName} — ${meta.label}` : undefined}>
          <span className="grid h-[34px] w-[34px] flex-none place-items-center rounded-full bg-[#0a66c2] text-[12px] font-bold text-white">{initials}</span>
          {!collapsed && (
            <span className="min-w-0">
              <b className="block truncate whitespace-nowrap text-[13px] font-bold leading-[1.25] text-[#101828]">{displayName}</b>
              <span className="block truncate whitespace-nowrap text-[12px] text-[#8790a2]">{meta.label}</span>
            </span>
          )}
        </div>

        {collapsed ? (
          <div className="flex flex-col items-center gap-1" role="group" aria-label="Role Switcher (X-Demo-Role)">
            {(Object.keys(ROLE_META) as Role[]).map(r => (
              <button key={r} type="button" onClick={() => onRole(r)} title={`${r} — ${ROLE_META[r].hint}`} aria-pressed={role === r}
                className={cn("grid h-[34px] w-[34px] place-items-center rounded-[10px] text-[#8790a2] transition-colors hover:bg-[#f7f8fb] hover:text-[#101828]",
                  role === r && "bg-[#eaf2fc] text-[#0a66c2] hover:bg-[#eaf2fc] hover:text-[#0a66c2]")}>
                {ROLE_ICONS[r]}
              </button>
            ))}
          </div>
        ) : (
          <div className="grid grid-cols-3 gap-[2px] rounded-[11px] border border-[#e6e9f0] bg-[#f7f8fb] p-[3px]" role="group" aria-label="Role Switcher (X-Demo-Role)">
            {(Object.keys(ROLE_META) as Role[]).map(r => (
              <button key={r} type="button" onClick={() => onRole(r)} title={`${r} — ${ROLE_META[r].hint}`} aria-pressed={role === r}
                className={cn("inline-flex h-[28px] items-center justify-center gap-1 rounded-[8px] px-1 text-[11px] font-bold text-[#5b6476] transition-colors hover:text-[#101828]",
                  role === r && "bg-white text-[#101828] shadow-[0_1px_2px_rgba(16,24,40,0.08),0_0_0_1px_#e6e9f0]")}>
                {ROLE_META[r].label}
              </button>
            ))}
          </div>
        )}
      </div>
    </aside>
  );
}
