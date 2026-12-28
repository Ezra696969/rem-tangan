"use client";
import { ArrowUpRight, Clock, PanelLeftClose, PanelLeftOpen, ShieldCheck, Wallet } from "lucide-react";
import type { Health } from "@/lib/types";
import { cn } from "@/lib/utils";
import { BrakeMark } from "./Brake";

export type TabId = "mobile" | "reviewer" | "agent" | "audit";
export type CustomerSection = "home" | "pay" | "activity" | "protection";
export type Connection = "loading" | "ok" | "down";

/** Identitas jalur bernomor untuk admin (selaras dengan judul tiap halaman). */
const ADMIN_ITEMS: { id: TabId; label: string; short: string; n: number; route: string }[] = [
  { id: "agent", label: "Penyelidik AI", short: "Cek AI", n: 2, route: "bg-route-2" },
  { id: "reviewer", label: "Perlu diputuskan", short: "Keputusan", n: 3, route: "bg-route-3" },
  { id: "audit", label: "Audit log", short: "Audit", n: 4, route: "bg-route-4" },
];

/** Menu nasabah 4 bagian ala aplikasi m-banking (memakai ikon yang sudah tersedia). */
const CUSTOMER_ITEMS: { id: CustomerSection; label: string; short: string; icon: typeof Wallet }[] = [
  { id: "home", label: "Beranda", short: "Beranda", icon: Wallet },
  { id: "pay", label: "Pembayaran", short: "Bayar", icon: ArrowUpRight },
  { id: "activity", label: "Aktivitas", short: "Aktivitas", icon: Clock },
  { id: "protection", label: "Proteksi", short: "Proteksi", icon: ShieldCheck },
];

type NavProps = {
  tabs: TabId[];
  tab: TabId;
  onTab: (t: TabId) => void;
  pendingCount: number;
  customerSection: CustomerSection;
  onCustomerSection: (s: CustomerSection) => void;
};

function RouteBadge({ n, route, className }: { n: number; route: string; className?: string }) {
  return (
    <span aria-hidden="true" className={cn("font-sign grid h-[26px] w-[26px] flex-none place-items-center rounded-full text-[14px] leading-none text-white", route, className)}>
      {n}
    </span>
  );
}

function PendingCount({ count, className }: { count: number; className?: string }) {
  if (!count) return null;
  return (
    <span aria-hidden="true" className={cn("grid min-w-[20px] place-items-center rounded-md bg-console-ink px-1.5 py-0.5 text-[11px] font-bold leading-3.5 text-[#14181d]", className)}>
      {count > 99 ? "99+" : count}
    </span>
  );
}

export function SystemStatus({ connection, health, onRail }: { connection: Connection; health: Health | null; onRail?: boolean }) {
  const ai = health?.ai_mode !== "gemini" ? "AI nonaktif (mode cadangan)" : health.ai_last_error ? "Gemini bermasalah" : "Gemini aktif";
  const aiBad = ai !== "Gemini aktif";
  const dot = (bad: boolean) => <i aria-hidden="true" className={cn("mr-2 inline-block h-2 w-2 rounded-full align-middle", bad ? "bg-[#ff6b61]" : "bg-[#3fae6a]")} />;
  return (
    <div className={cn("space-y-1 text-[12.5px] leading-5", onRail ? "px-2 text-console-ink-2" : "rounded-xl border border-line bg-surface p-3 text-ink-2")} aria-live="polite">
      {connection === "ok" && <p>{dot(false)}Server tersambung</p>}
      {connection === "down" && <p>{dot(true)}Server terputus</p>}
      {health && <p>{dot(aiBad)}{ai}</p>}
      {onRail && <p className="pt-1 text-[11.5px] text-console-ink-2/80">Penahanan berjalan otomatis tanpa AI. Semua data fiktif.</p>}
    </div>
  );
}

export default function Sidebar({
  tabs, tab, onTab, pendingCount, customerSection, onCustomerSection,
  collapsed, canExpand, onToggleCollapse, connection, health,
}: NavProps & {
  collapsed: boolean; canExpand: boolean; onToggleCollapse: () => void; connection: Connection; health: Health | null;
}) {
  const ToggleIcon = collapsed ? PanelLeftOpen : PanelLeftClose;
  const isCustomer = tabs.includes("mobile");

  return (
    <aside className="on-console sticky top-0 hidden h-[100dvh] flex-col bg-console p-3.5 text-console-ink md:flex">
      <div className={cn("mb-7 flex items-center gap-2.5 py-1", collapsed ? "flex-col" : "ps-1.5")}>
        <BrakeMark className="h-8 w-8 flex-none" />
        {!collapsed && <span className="font-sign min-w-0 flex-1 whitespace-nowrap text-[22px] leading-6 tracking-[0.06em]">REM TANGAN</span>}
        {canExpand && (
          <button type="button" onClick={onToggleCollapse} aria-expanded={!collapsed} aria-label={collapsed ? "Lebarkan menu" : "Ciutkan menu"}
            className="grid h-9 w-9 flex-none place-items-center rounded-lg text-console-ink-2 transition-colors hover:bg-console-2 hover:text-console-ink">
            <ToggleIcon className="h-[18px] w-[18px]" />
          </button>
        )}
      </div>

      <nav aria-label="Menu utama" className="flex flex-1 flex-col gap-1 overflow-y-auto">
        {isCustomer ? CUSTOMER_ITEMS.map(({ id, label, icon: Icon }) => {
          const active = customerSection === id;
          return (
            <button key={id} type="button" onClick={() => onCustomerSection(id)} aria-current={active ? "page" : undefined} title={collapsed ? label : undefined}
              className={cn(
                "flex min-h-11 items-center gap-3 rounded-xl px-3 text-start text-[14.5px] font-medium text-console-ink-2 transition-colors hover:bg-console-2/70 hover:text-console-ink",
                active && "bg-console-2 font-semibold text-console-ink",
                collapsed && "justify-center px-0",
              )}>
              <Icon className="h-[19px] w-[19px] flex-none" />
              <span className={collapsed ? "sr-only" : "flex-1 truncate"}>{label}</span>
            </button>
          );
        }) : ADMIN_ITEMS.filter(i => tabs.includes(i.id)).map(({ id, label, n, route }) => {
          const active = tab === id;
          const count = id === "reviewer" ? pendingCount : 0;
          return (
            <button key={id} type="button" onClick={() => onTab(id)} aria-current={active ? "page" : undefined}
              aria-label={count ? `${label}, ${count} menunggu keputusan` : label} title={collapsed ? label : undefined}
              className={cn(
                "relative flex min-h-11 items-center gap-3 rounded-xl px-2.5 text-start text-[14.5px] font-medium text-console-ink-2 transition-colors hover:bg-console-2/70 hover:text-console-ink",
                active && "bg-console-2 font-semibold text-console-ink",
                collapsed && "justify-center px-0",
              )}>
              <RouteBadge n={n} route={route} />
              <span className={collapsed ? "sr-only" : "flex-1 truncate"}>{label}</span>
              {count > 0 && <PendingCount count={count} className={collapsed ? "absolute end-1 top-1 ring-2 ring-console" : undefined} />}
            </button>
          );
        })}
      </nav>

      {!collapsed && <div className="border-t border-console-line/60 pt-3.5"><SystemStatus connection={connection} health={health} onRail /></div>}
    </aside>
  );
}

/** Menu bawah mobile untuk nasabah (4 menu) maupun admin (3 menu). */
export function BottomNav({ tabs, tab, onTab, pendingCount, customerSection, onCustomerSection }: NavProps) {
  const isCustomer = tabs.includes("mobile");
  return (
    <nav aria-label="Menu utama" className="on-console fixed inset-x-0 bottom-0 z-30 flex gap-1 bg-console px-2 py-1.5 pb-[max(6px,env(safe-area-inset-bottom))] md:hidden">
      {isCustomer ? CUSTOMER_ITEMS.map(({ id, short, icon: Icon }) => {
        const active = customerSection === id;
        return (
          <button key={id} type="button" onClick={() => onCustomerSection(id)} aria-current={active ? "page" : undefined}
            className={cn(
              "flex min-h-12 flex-1 flex-col items-center justify-center gap-1 rounded-xl text-[11.5px] font-semibold leading-4 text-console-ink-2 transition-colors",
              active && "bg-console-2 text-console-ink",
            )}>
            <Icon className="h-[19px] w-[19px]" />
            {short}
          </button>
        );
      }) : ADMIN_ITEMS.filter(i => tabs.includes(i.id)).map(({ id, short, n, route }) => {
        const active = tab === id;
        const count = id === "reviewer" ? pendingCount : 0;
        return (
          <button key={id} type="button" onClick={() => onTab(id)} aria-current={active ? "page" : undefined}
            aria-label={count ? `${short}, ${count} menunggu keputusan` : short}
            className={cn(
              "relative flex min-h-12 flex-1 flex-col items-center justify-center gap-1 rounded-xl text-[11.5px] font-semibold leading-4 text-console-ink-2 transition-colors",
              active && "bg-console-2 text-console-ink",
            )}>
            <RouteBadge n={n} route={route} className="h-[22px] w-[22px] text-[13px]" />
            {count > 0 && <PendingCount count={count} className="absolute end-2 top-1 ring-2 ring-console" />}
            {short}
          </button>
        );
      })}
    </nav>
  );
}
