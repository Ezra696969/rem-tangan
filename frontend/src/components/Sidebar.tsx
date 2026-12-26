"use client";
import { PanelLeftClose, PanelLeftOpen, Wallet, ClipboardCheck, FileSearch, ScrollText, type LucideIcon } from "lucide-react";
import type { Health } from "@/lib/types";
import { cn } from "@/lib/utils";
import { BrakeMark } from "./Brake";
import { Status } from "./ui";

export type TabId = "mobile" | "reviewer" | "agent" | "audit";
export type Connection = "loading" | "ok" | "down";

const ITEMS: { id: TabId; label: string; short: string; icon: LucideIcon }[] = [
  { id: "mobile", label: "Mobile banking", short: "Transfer", icon: Wallet },
  { id: "agent", label: "AI Evidence Agent", short: "Agen AI", icon: FileSearch },
  { id: "reviewer", label: "Antrean peninjauan", short: "Peninjauan", icon: ClipboardCheck },
  { id: "audit", label: "Audit log", short: "Audit", icon: ScrollText },
];

type NavProps = { tab: TabId; onTab: (t: TabId) => void; pendingCount: number };

const navLabel = (id: TabId, label: string, count: number) => id === "reviewer" && count ? `${label}, ${count} menunggu keputusan` : undefined;

function PendingCount({ count, className }: { count: number; className?: string }) {
  if (!count) return null;
  return <span aria-hidden="true" className={cn("text-[12px] text-ink-2", className)}>{count > 99 ? "99+" : count}</span>;
}

/** Keadaan server dan AI. Dipakai di sidebar, dan di kaki halaman pada layar kecil. */
export function SystemStatus({ connection, health }: { connection: Connection; health: Health | null }) {
  const ai = health?.ai_mode !== "gemini" ? "AI mati, memakai mode cadangan" : health.ai_last_error ? "Gemini bermasalah" : "Gemini aktif";
  return (
    <div className="space-y-1" aria-live="polite">
      {connection === "ok" && <Status tone="ok" className="flex">Server tersambung</Status>}
      {connection === "down" && <Status tone="bad" className="flex">Server terputus</Status>}
      {health && <Status tone={ai === "Gemini aktif" ? "ok" : "bad"} className="flex">{ai}</Status>}
    </div>
  );
}

export default function Sidebar({ tab, onTab, pendingCount, collapsed, canExpand, onToggleCollapse, connection, health }: NavProps & {
  collapsed: boolean; canExpand: boolean; onToggleCollapse: () => void; connection: Connection; health: Health | null;
}) {
  const ToggleIcon = collapsed ? PanelLeftOpen : PanelLeftClose;
  return (
    <aside className="sticky top-0 hidden h-[100dvh] flex-col border-e border-line bg-surface p-3 md:flex">
      <div className={cn("mb-4 flex items-center gap-3 py-1", collapsed ? "flex-col" : "ps-2")}>
        <BrakeMark className="h-8 w-8 flex-none" />
        {!collapsed && <span className="flex-1 whitespace-nowrap text-[15px] font-semibold">REM TANGAN</span>}
        {canExpand && (
          <button type="button" onClick={onToggleCollapse} aria-expanded={!collapsed} aria-label={collapsed ? "Lebarkan menu" : "Ciutkan menu"}
            className="grid h-9 w-9 flex-none place-items-center rounded-lg text-ink-3 transition-colors hover:bg-raised hover:text-ink">
            <ToggleIcon className="h-[18px] w-[18px]" />
          </button>
        )}
      </div>
      <nav aria-label="Menu utama" className="flex flex-1 flex-col gap-1 overflow-y-auto">
        {ITEMS.map(({ id, label, icon: Icon }) => {
          const active = tab === id;
          return (
            <button key={id} type="button" onClick={() => onTab(id)} aria-current={active ? "page" : undefined} aria-label={navLabel(id, label, pendingCount)} title={collapsed ? label : undefined}
              className={cn("relative flex min-h-10 items-center gap-2.5 rounded-lg px-3 text-start font-medium text-ink-2 transition-colors hover:bg-raised hover:text-ink", active && "bg-raised text-ink", collapsed && "justify-center px-0")}>
              <Icon className="h-[18px] w-[18px] flex-none" />
              <span className={collapsed ? "sr-only" : "flex-1"}>{label}</span>
              {id === "reviewer" && <PendingCount count={pendingCount} className={collapsed ? "absolute end-1.5 top-0.5" : undefined} />}
            </button>
          );
        })}
      </nav>
      {!collapsed && <div className="px-3 pb-2 pt-4"><SystemStatus connection={connection} health={health} /></div>}
    </aside>
  );
}

/** Menu bawah untuk layar kecil. */
export function BottomNav({ tab, onTab, pendingCount }: NavProps) {
  return (
    <nav aria-label="Menu utama" className="fixed inset-x-0 bottom-0 z-30 grid grid-cols-4 border-t border-line bg-surface px-2 pb-[env(safe-area-inset-bottom)] md:hidden">
      {ITEMS.map(({ id, short, icon: Icon }) => {
        const active = tab === id;
        return (
          <button key={id} type="button" onClick={() => onTab(id)} aria-current={active ? "page" : undefined} aria-label={navLabel(id, short, pendingCount)}
            className={cn("relative flex min-h-14 flex-col items-center justify-center gap-1 text-[12px] font-medium leading-4 text-ink-3", active && "text-ink")}>
            {active && <span className="absolute inset-x-5 top-0 h-0.5 rounded-full bg-ink" aria-hidden="true" />}
            <span className="relative"><Icon className="h-[18px] w-[18px]" />{id === "reviewer" && <PendingCount count={pendingCount} className="absolute -top-1.5 start-5" />}</span>
            {short}
          </button>
        );
      })}
    </nav>
  );
}
