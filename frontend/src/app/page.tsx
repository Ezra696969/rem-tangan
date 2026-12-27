"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { CircleCheck, TriangleAlert, X } from "lucide-react";
import Header from "@/components/Header";
import Sidebar, { BottomNav, SystemStatus, type Connection, type TabId } from "@/components/Sidebar";
import MobileBankingTab from "@/components/MobileBankingTab";
import ReviewerConsoleTab from "@/components/ReviewerConsoleTab";
import AgentLabTab from "@/components/AgentLabTab";
import AuditArchitectureTab from "@/components/AuditArchitectureTab";
import Guide from "@/components/Guide";
import { Button, Note } from "@/components/ui";
import type { CaseTarget, Health, MeAccount, Role } from "@/lib/types";
import { api, ApiError } from "@/lib/api";
import { cn } from "@/lib/utils";

const TITLES: Record<TabId, { title: string; sub?: string }> = {
  mobile: { title: "Mobile banking", sub: "Transfer yang berhenti sebentar kalau tujuannya punya bukti kuat" },
  reviewer: { title: "Perlu diputuskan" },
  agent: { title: "Cek tujuan uang" },
  audit: { title: "Audit log", sub: "Siapa melakukan apa, dan kapan" },
};
/** Langkah panduan yang ditebalkan di tiap layar. Layar lain tidak punya panduan. */
const GUIDE_STEPS: Partial<Record<TabId, number[]>> = { agent: [0, 1], reviewer: [2] };
const SIDEBAR_KEY = "rem-tangan-sidebar";
const GUIDE_KEY = "rt-panduan";

export default function Page() {
  const [tab, setTab] = useState<TabId>("mobile");
  const [role, setRoleState] = useState<Role>("END_USER");
  const [theme, setTheme] = useState<"light" | "dark">("light");
  const [health, setHealth] = useState<Health | null>(null);
  const [connection, setConnection] = useState<Connection>("loading");
  const [me, setMe] = useState<MeAccount | null>(null);
  const [resetting, setResetting] = useState(false);
  const [refreshKey, setRefreshKey] = useState(0);
  const [pendingCount, setPendingCount] = useState(0);
  const [collapsed, setCollapsed] = useState(false);
  const [narrow, setNarrow] = useState(false);
  const [guideOpen, setGuideOpen] = useState<boolean | null>(null); // null: pilihan di browser belum dibaca
  const [caseTarget, setCaseTarget] = useState<CaseTarget | null>(null);
  const [rechecking, setRechecking] = useState<string | null>(null);
  const [resetCount, setResetCount] = useState(0);
  const [toast, setToast] = useState<{ msg: string; ok: boolean } | null>(null);
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);

  const notify = useCallback((msg: string, ok = true) => {
    if (toastTimer.current) clearTimeout(toastTimer.current);
    setToast(msg ? { msg, ok } : null);
    if (ok) toastTimer.current = setTimeout(() => setToast(null), 6000);
  }, []);

  const setRole = useCallback((r: Role) => {
    setRoleState(r);
    try { localStorage.setItem("rt-role", r); } catch { /* abaikan */ }
  }, []);

  const toggleTheme = useCallback(() => {
    setTheme(prev => {
      const next = prev === "dark" ? "light" : "dark";
      document.documentElement.dataset.theme = next;
      try { localStorage.setItem("rt-theme", next); } catch { /* abaikan */ }
      return next;
    });
  }, []);

  const showGuide = useCallback((open: boolean) => {
    setGuideOpen(open);
    try { localStorage.setItem(GUIDE_KEY, open ? "buka" : "tutup"); } catch { /* abaikan */ }
    // Tombol yang baru ditekan hilang, jadi fokusnya pindah ke pasangannya.
    setTimeout(() => document.getElementById(open ? "tutup-panduan" : "cara-kerja")?.focus(), 0);
  }, []);

  const openTab = useCallback((t: TabId, target: CaseTarget | null = null) => {
    setTab(t);
    setCaseTarget(target);
    document.title = `${TITLES[t].title} | REM TANGAN`;
    window.scrollTo(0, 0);
    headingRef.current?.focus({ preventScroll: true });
  }, []);

  useEffect(() => {
    const saved = localStorage.getItem("rt-role");
    if (saved === "REVIEWER" || saved === "ADMIN") setRoleState(saved);
    const savedTheme = localStorage.getItem("rt-theme");
    if (savedTheme === "dark") { setTheme("dark"); document.documentElement.dataset.theme = "dark"; }
    if (localStorage.getItem(SIDEBAR_KEY) === "ciut") setCollapsed(true);
    setGuideOpen(localStorage.getItem(GUIDE_KEY) !== "tutup");
    const mq = window.matchMedia("(max-width: 1099px)");
    const apply = () => setNarrow(mq.matches);
    apply();
    mq.addEventListener("change", apply);
    return () => mq.removeEventListener("change", apply);
  }, []);

  const toggleCollapse = useCallback(() => {
    setCollapsed(v => {
      try { localStorage.setItem(SIDEBAR_KEY, v ? "luas" : "ciut"); } catch { /* abaikan */ }
      return !v;
    });
  }, []);

  const refresh = useCallback(async () => {
    try {
      const [h, m] = await Promise.all([api.health(role), api.getMe(role)]);
      setHealth(h); setMe(m); setConnection("ok");
    } catch {
      setConnection("down"); setHealth(null);
      return;
    }
    try { setPendingCount((await api.getReviews({ status: "OPEN" }, role)).items.length); } catch { /* angka di menu boleh terlambat */ }
  }, [role]);

  useEffect(() => { refresh(); }, [refresh]);

  const bump = useCallback(async () => { setRefreshKey(k => k + 1); await refresh(); }, [refresh]);

  async function resetDemo() {
    setResetting(true);
    try { await api.resetBalance(true, role); notify("Demo kembali ke awal."); setResetCount(n => n + 1); await bump(); }
    catch (e) { notify(e instanceof ApiError ? e.message : "Reset demo gagal. Coba lagi.", false); }
    finally { setResetting(false); }
  }

  const sideCollapsed = collapsed || narrow;
  const nav = { tab, onTab: (t: TabId) => openTab(t), pendingCount };
  const guideSteps = GUIDE_STEPS[tab];

  return (
    <div className="min-h-[100dvh] md:grid md:grid-cols-[var(--side)_minmax(0,1fr)]" style={{ "--side": sideCollapsed ? "68px" : "252px" } as React.CSSProperties}>
      <a href="#konten" className="sr-only z-50 rounded-xl bg-accent px-4 py-2 text-on-accent focus:not-sr-only focus:fixed focus:start-4 focus:top-4">Lewati ke isi halaman</a>
      <Sidebar {...nav} collapsed={sideCollapsed} canExpand={!narrow} onToggleCollapse={toggleCollapse} connection={connection} health={health} />

      <div className="wash flex min-w-0 flex-col">
        <Header title={TITLES[tab].title} subtitle={TITLES[tab].sub} narrow={!!guideSteps} onShowGuide={guideSteps && guideOpen === false ? () => showGuide(true) : undefined} role={role} onRole={setRole} onReset={resetDemo} resetting={resetting} theme={theme} onToggleTheme={toggleTheme} headingRef={headingRef} />

        <main id="konten" tabIndex={-1} className={cn("mx-auto w-full flex-1 px-4 pb-28 pt-[22px] outline-none sm:px-8 md:pb-12", guideSteps ? "max-w-[1080px]" : "max-w-[1360px]")}>
          {connection === "down" && (
            <Note tone="bad" icon={<TriangleAlert className="h-[18px] w-[18px]" />} className="mb-6">
              <p className="font-semibold">Server belum tersambung</p>
              <p className="mt-1 text-ink-2">Data tidak bisa dimuat. Jalankan backend di <span className="break-all font-mono text-[13px]">{api.base}</span>, lalu sambungkan lagi.</p>
              <Button size="sm" onClick={bump} className="mt-3">Sambungkan lagi</Button>
            </Note>
          )}

          {guideSteps && guideOpen && <Guide now={guideSteps} onClose={() => showGuide(false)} />}

          {tab === "mobile" && <MobileBankingTab me={me} role={role} onRefresh={bump} notify={notify} />}
          {tab === "reviewer" && <ReviewerConsoleTab role={role} transactions={me?.transactions ?? []} target={caseTarget} rechecking={rechecking} onRechecking={setRechecking} onSwitchRole={setRole} onChanged={bump} notify={notify} refreshKey={refreshKey} />}
          {/* Tetap terpasang, supaya penyelidikan yang sedang berjalan tidak hilang saat pindah layar. */}
          <div hidden={tab !== "agent"}><AgentLabTab key={resetCount} role={role} visible={tab === "agent"} notify={notify} onDone={bump} onOpenCase={t => openTab("reviewer", t)} /></div>
          {tab === "audit" && <AuditArchitectureTab role={role} notify={notify} refreshKey={refreshKey} />}

          <footer className="mt-12 flex flex-col gap-4 text-[12.5px] text-ink-3">
            <div className={cn(!sideCollapsed && "md:hidden")}><SystemStatus connection={connection} health={health} /></div>
            <p className="max-w-[75ch]">Demo edukasi dengan data fiktif, bukan layanan bank sungguhan. Tujuan tanpa bukti belum tentu aman.</p>
          </footer>
        </main>
      </div>

      <BottomNav {...nav} />

      <div role="status" className="pointer-events-none fixed inset-x-4 bottom-20 z-40 flex justify-center md:inset-x-auto md:bottom-6 md:end-6">
        {toast && (
          <div className="fade-in pointer-events-auto flex max-w-md items-start gap-3 rounded-2xl border border-line bg-surface py-3 pe-2 ps-3.5 shadow-card-lg">
            <span className={cn("grid h-7 w-7 flex-none place-items-center rounded-lg", toast.ok ? "bg-ok-soft text-ok" : "bg-bad-soft text-bad")}>
              {toast.ok ? <CircleCheck className="h-4 w-4" /> : <TriangleAlert className="h-4 w-4" />}
            </span>
            <span className={cn("min-w-0 flex-1 self-center break-words text-[13.5px]", !toast.ok && "font-medium")}>{toast.msg}</span>
            <button type="button" onClick={() => setToast(null)} aria-label="Tutup pesan" className="grid h-8 w-8 flex-none place-items-center rounded-lg text-ink-3 transition-colors hover:bg-raised hover:text-ink"><X className="h-4 w-4" /></button>
          </div>
        )}
      </div>
    </div>
  );
}
