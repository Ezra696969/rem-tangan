"use client";
import { PanelLeftClose, PanelLeftOpen, Wallet, ClipboardCheck, FileSearch, ScrollText, type LucideIcon } from "lucide-react";
import type { Health } from "@/lib/types";
import { cn } from "@/lib/utils";
import { BrakeMark } from "./Brake";

export type TabId = "mobile" | "reviewer" | "agent" | "audit";
export type Connection = "loading" | "ok" | "down";

const ITEMS: { id: TabId; label: string; short: string; icon: LucideIcon }[] = [
  { id: "mobile", label: "Mobile banking", short: "Transfer", icon: Wallet },
  { id: "agent", label: "Penyelidik AI", short: "Penyelidik AI", icon: FileSearch },
  { id: "reviewer", label: "Perlu diputuskan", short: "Perlu diputuskan", icon: ClipboardCheck },
  { id: "audit", label: "Audit log", short: "Audit", icon: ScrollText },
];

type NavProps = { tabs: TabId[]; tab: TabId; onTab: (t: TabId) => void; pendingCount: number };

const navLabel = (id: TabId, label: string, count: number) => id === "reviewer" && count ? `${label}, ${count} menunggu keputusan` : undefined;

function PendingCount({ count, active, className }: { count: number; active?: boolean; className?: string }) {
  if (!count) return null;
  return (
    <span aria-hidden="true" className={cn("grid min-w-[20px] place-items-center rounded-full px-1.5 py-0.5 text-[11px] font-bold leading-none", active ? "bg-accent text-on-accent" : "bg-raised text-ink-2", className)}>
      {count > 99 ? "99+" : count}
    </span>
  );
}

/** Keadaan server dan AI: teks biasa, merah hanya kalau ada masalah. Pindah ke kaki halaman saat menunya ciut. */
export function SystemStatus({ connection, health }: { connection: Connection; health: Health | null }) {
  const ai = health?.ai_mode !== "gemini" ? "AI mati, memakai mode cadangan" : health.ai_last_error ? "Gemini bermasalah" : "Gemini aktif";
  return (
    <div className="text-[13px] leading-5 text-ink-2" aria-live="polite">
      {connection === "ok" && <p>Server tersambung</p>}
      {connection === "down" && <p className="font-medium text-bad">Server terputus</p>}
      {health && <p className={cn(ai !== "Gemini aktif" && "font-medium text-bad")}>{ai}</p>}
    </div>
  );
}

export default function Sidebar({ tabs, tab, onTab, pendingCount, collapsed, canExpand, onToggleCollapse, connection, health }: NavProps & {
  collapsed: boolean; canExpand: boolean; onToggleCollapse: () => void; connection: Connection; health: Health | null;
}) {
  const ToggleIcon = collapsed ? PanelLeftOpen : PanelLeftClose;
  return (
    <aside className="sticky top-[var(--bar-h)] hidden h-[calc(100dvh-var(--bar-h))] flex-col border-e border-line bg-surface p-3 md:flex">
      <div className={cn("mb-5 flex items-center gap-2.5 py-1", collapsed ? "flex-col" : "ps-1.5")}>
        <BrakeMark className="h-9 w-9 flex-none shadow-ctrl rounded-[10px]" />
        {!collapsed && (
          <span className="min-w-0 flex-1 whitespace-nowrap text-[15px] font-bold text-ink">REM TANGAN</span>
        )}
        {canExpand && (
          <button type="button" onClick={onToggleCollapse} aria-expanded={!collapsed} aria-label={collapsed ? "Lebarkan menu" : "Ciutkan menu"}
            className="grid h-9 w-9 flex-none place-items-center rounded-xl text-ink-3 transition-colors hover:bg-raised hover:text-ink">
            <ToggleIcon className="h-[18px] w-[18px]" />
          </button>
        )}
      </div>
      <nav aria-label="Menu utama" className="flex flex-1 flex-col gap-1 overflow-y-auto">
        {ITEMS.filter(i => tabs.includes(i.id)).map(({ id, label, icon: Icon }) => {
          const active = tab === id;
          return (
            <button key={id} type="button" onClick={() => onTab(id)} aria-current={active ? "page" : undefined} aria-label={navLabel(id, label, pendingCount)} title={collapsed ? label : undefined}
              className={cn(
                "relative flex min-h-11 items-center gap-2.5 rounded-xl px-3 text-start text-[13.5px] font-medium text-ink-2 transition-colors hover:bg-raised hover:text-ink",
                active && "bg-accent-soft font-semibold text-accent hover:bg-accent-soft hover:text-accent",
                collapsed && "justify-center px-0",
              )}>
              <Icon className="h-[18px] w-[18px] flex-none" />
              <span className={collapsed ? "sr-only" : "flex-1 truncate"}>{label}</span>
              {id === "reviewer" && <PendingCount count={pendingCount} active={active} className={collapsed ? "absolute end-1 top-1" : undefined} />}
            </button>
          );
        })}
      </nav>
      {!collapsed && <div className="p-3"><SystemStatus connection={connection} health={health} /></div>}
    </aside>
  );
}

/** Menu bawah untuk layar kecil (gaya pil biru lembut seperti referensi). */
export function BottomNav({ tabs, tab, onTab, pendingCount }: NavProps) {
  if (tabs.length < 2) return null;
  return (
    <nav aria-label="Menu utama" className="fixed inset-x-0 bottom-0 z-30 flex gap-1 border-t border-line bg-surface/95 px-2 py-1.5 pb-[max(6px,env(safe-area-inset-bottom))] backdrop-blur-md md:hidden">
      {ITEMS.filter(i => tabs.includes(i.id)).map(({ id, short, icon: Icon }) => {
        const active = tab === id;
        return (
          <button key={id} type="button" onClick={() => onTab(id)} aria-current={active ? "page" : undefined} aria-label={navLabel(id, short, pendingCount)}
            className={cn("relative flex min-h-12 flex-auto flex-col items-center justify-center gap-0.5 rounded-xl text-[11.5px] font-medium leading-4 text-ink-3 transition-colors", active && "bg-accent-soft font-semibold text-accent")}>
            <span className="relative"><Icon className="h-[18px] w-[18px]" />{id === "reviewer" && <PendingCount count={pendingCount} active={active} className="absolute -top-2 start-4" />}</span>
            {short}
          </button>
        );
      })}
    </nav>
  );
}
