"use client";
import { PanelLeftClose, PanelLeftOpen, type LucideIcon } from "lucide-react";
import type { Health } from "@/lib/types";
import { cn } from "@/lib/utils";
import { BrakeMark } from "./Brake";

export type TabId = "mobile" | "reviewer" | "agent" | "audit";
export type Connection = "loading" | "ok" | "down";

/** Setiap menu adalah satu "jalur" bernomor, seperti lencana jalur KRL. Warna jalur hanya identitas menu. */
const ITEMS: { id: TabId; label: string; short: string; n: number; route: string }[] = [
  { id: "mobile", label: "Mobile banking", short: "Transfer", n: 1, route: "bg-route-1" },
  { id: "agent", label: "AI Evidence Agent", short: "Agen AI", n: 2, route: "bg-route-2" },
  { id: "reviewer", label: "Antrean peninjauan", short: "Peninjauan", n: 3, route: "bg-route-3" },
  { id: "audit", label: "Audit log", short: "Audit", n: 4, route: "bg-route-4" },
];

type NavProps = { tab: TabId; onTab: (t: TabId) => void; pendingCount: number };

const navLabel = (id: TabId, label: string, count: number) => id === "reviewer" && count ? `${label}, ${count} menunggu keputusan` : undefined;

function RouteBadge({ n, route, className }: { n: number; route: string; className?: string }) {
  return (
    <span aria-hidden="true" className={cn("grid h-[26px] w-[26px] flex-none place-items-center rounded-full font-display text-[15px] leading-none text-white", route, className)}>
      {n}
    </span>
  );
}

function PendingCount({ count, className }: { count: number; className?: string }) {
  if (!count) return null;
  return (
    <span aria-hidden="true" className={cn("grid min-w-[22px] place-items-center rounded bg-console-ink px-1.5 py-0.5 text-[12px] font-bold leading-4 text-[#14181d]", className)}>
      {count > 99 ? "99+" : count}
    </span>
  );
}

/** Keadaan server dan AI. Teks polos dengan titik, bukan kapsul. */
export function SystemStatus({ connection, health, onRail }: { connection: Connection; health: Health | null; onRail?: boolean }) {
  const ai = health?.ai_mode !== "gemini" ? "AI mati, memakai mode cadangan" : health.ai_last_error ? "Gemini bermasalah" : "Gemini aktif";
  const aiBad = ai !== "Gemini aktif";
  const dot = (bad: boolean) => <i aria-hidden="true" className={cn("mr-2 inline-block h-2 w-2 rounded-full align-middle", bad ? "bg-[#ff6b61]" : "bg-[#3fae6a]")} />;
  return (
    <div className={cn("space-y-1 text-[12.5px] leading-5", onRail ? "px-2 text-console-ink-2" : "rounded-lg border border-line bg-surface p-3 text-ink-2")} aria-live="polite">
      {connection === "ok" && <p>{dot(false)}Server tersambung</p>}
      {connection === "down" && <p>{dot(true)}Server terputus</p>}
      {health && <p>{dot(aiBad)}{ai}</p>}
      {onRail && <p className="pt-1 text-[11.5px] text-console-ink-2/80">Engine sinkron, tanpa LLM. Semua data sintetis.</p>}
    </div>
  );
}

export default function Sidebar({ tab, onTab, pendingCount, collapsed, canExpand, onToggleCollapse, connection, health }: NavProps & {
  collapsed: boolean; canExpand: boolean; onToggleCollapse: () => void; connection: Connection; health: Health | null;
}) {
  const ToggleIcon = collapsed ? PanelLeftOpen : PanelLeftClose;
  return (
    <aside className="on-console sticky top-0 hidden h-[100dvh] flex-col bg-console p-3.5 text-console-ink md:flex">
      <div className={cn("mb-7 flex items-center gap-2.5 py-1", collapsed ? "flex-col" : "ps-1.5")}>
        <BrakeMark className="h-8 w-8 flex-none" />
        {!collapsed && (
          <div className="min-w-0 flex-1">
            <span className="font-display block whitespace-nowrap text-[24px] leading-6 tracking-[0.08em]">REM TANGAN</span>
          </div>
        )}
        {canExpand && (
          <button type="button" onClick={onToggleCollapse} aria-expanded={!collapsed} aria-label={collapsed ? "Lebarkan menu" : "Ciutkan menu"}
            className="grid h-9 w-9 flex-none place-items-center rounded-lg text-console-ink-2 transition-colors hover:bg-console-2 hover:text-console-ink">
            <ToggleIcon className="h-[18px] w-[18px]" />
          </button>
        )}
      </div>
      {!collapsed && <p className="eyebrow mb-1.5 px-2 text-console-ink-2/80">Jalur</p>}
      <nav aria-label="Menu utama" className="flex flex-1 flex-col gap-1 overflow-y-auto">
        {ITEMS.map(({ id, label, n, route }) => {
          const active = tab === id;
          return (
            <button key={id} type="button" onClick={() => onTab(id)} aria-current={active ? "page" : undefined} aria-label={navLabel(id, label, pendingCount)} title={collapsed ? label : undefined}
              className={cn(
                "relative flex min-h-11 items-center gap-3 rounded-md px-2 text-start text-[15px] font-semibold text-console-ink-2 transition-colors hover:bg-console-2 hover:text-console-ink",
                active && "bg-console-2 text-console-ink shadow-[inset_3px_0_0_var(--console-ink)]",
                collapsed && "justify-center px-0",
              )}>
              <RouteBadge n={n} route={route} />
              <span className={collapsed ? "sr-only" : "flex-1 truncate"}>{label}</span>
              {id === "reviewer" && <PendingCount count={pendingCount} className={collapsed ? "absolute end-0.5 top-0.5" : undefined} />}
            </button>
          );
        })}
      </nav>
      {!collapsed && <div className="pt-3"><SystemStatus connection={connection} health={health} onRail /></div>}
    </aside>
  );
}

/** Menu bawah untuk layar kecil: lencana jalur yang sama. */
export function BottomNav({ tab, onTab, pendingCount }: NavProps) {
  return (
    <nav aria-label="Menu utama" className="on-console fixed inset-x-0 bottom-0 z-30 grid grid-cols-4 gap-1 bg-console px-2 py-1.5 pb-[max(6px,env(safe-area-inset-bottom))] md:hidden">
      {ITEMS.map(({ id, short, n, route }) => {
        const active = tab === id;
        return (
          <button key={id} type="button" onClick={() => onTab(id)} aria-current={active ? "page" : undefined} aria-label={navLabel(id, short, pendingCount)}
            className={cn("relative flex min-h-12 flex-col items-center justify-center gap-0.5 rounded-md text-[12px] font-semibold leading-4 text-console-ink-2 transition-colors", active && "bg-console-2 text-console-ink shadow-[inset_0_-3px_0_var(--console-ink)]")}>
            <span className="relative"><RouteBadge n={n} route={route} className="h-[22px] w-[22px] text-[13px]" />{id === "reviewer" && <PendingCount count={pendingCount} className="absolute -end-3 -top-2" />}</span>
            {short}
          </button>
        );
      })}
    </nav>
  );
}
