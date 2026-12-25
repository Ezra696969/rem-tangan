"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { CheckCircle2, TriangleAlert, Shield } from "lucide-react";
import Header from "@/components/Header";
import Sidebar, { type TabId } from "@/components/Sidebar";
import MobileBankingTab from "@/components/MobileBankingTab";
import ReviewerConsoleTab from "@/components/ReviewerConsoleTab";
import AgentLabTab from "@/components/AgentLabTab";
import AuditArchitectureTab from "@/components/AuditArchitectureTab";
import type { Health, MeAccount, Role } from "@/lib/types";
import { api, ApiError } from "@/lib/api";
import { cn } from "@/lib/utils";
import { StatusPill } from "@/components/ui";

const TITLES: Record<TabId, { title: string; sub: string }> = {
  mobile: { title: "Mobile Banking", sub: "End-User · persetujuan sukarela & transfer" },
  reviewer: { title: "Antrean Peninjauan", sub: "HITL · antrean review & koreksi bukti" },
  agent: { title: "AI Evidence Agent", sub: "Sumber sintetis & tool-call trace" },
  audit: { title: "Audit Log & Arsitektur", sub: "Log append-only · guardrails & etika" },
};
const SIDEBAR_KEY = "rem-tangan-sidebar";

export default function Page() {
  const [tab, setTab] = useState<TabId>("mobile");
  const [role, setRoleState] = useState<Role>("END_USER");
  const [health, setHealth] = useState<Health | null>(null);
  const [backendOk, setBackendOk] = useState(false);
  const [me, setMe] = useState<MeAccount | null>(null);
  const [resetting, setResetting] = useState(false);
  const [refreshKey, setRefreshKey] = useState(0);
  const [pendingCount, setPendingCount] = useState(0);
  const [collapsed, setCollapsed] = useState(false);
  const [narrow, setNarrow] = useState(false);
  const [toast, setToast] = useState<{ msg: string; ok: boolean; id: number } | null>(null);
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const effectiveCollapsed = collapsed || narrow;

  const notify = useCallback((msg: string, ok = true) => {
    setToast({ msg, ok, id: Date.now() });
    if (toastTimer.current) clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(null), 6000);
  }, []);

  const setRole = useCallback((r: Role) => {
    setRoleState(r);
    try { localStorage.setItem("rt-role", r); } catch { /* ignore */ }
    notify(`Peran demo diganti ke ${r} (header X-Demo-Role).`);
  }, [notify]);

  useEffect(() => {
    const saved = localStorage.getItem("rt-role");
    if (saved === "REVIEWER" || saved === "ADMIN") setRoleState(saved);
    if (localStorage.getItem(SIDEBAR_KEY) === "ciut") setCollapsed(true);
    const mq = window.matchMedia("(max-width: 859px)");
    const apply = () => setNarrow(mq.matches);
    apply();
    mq.addEventListener("change", apply);
    return () => mq.removeEventListener("change", apply);
  }, []);

  const toggleCollapse = useCallback(() => {
    setCollapsed(v => {
      const next = !v;
      try { localStorage.setItem(SIDEBAR_KEY, next ? "ciut" : "luas"); } catch { /* ignore */ }
      return next;
    });
  }, []);

  const refresh = useCallback(async () => {
    try {
      const h = await api.health(role);
      setHealth(h); setBackendOk(true);
      const m = await api.getMe(role);
      setMe(m);
    } catch (e) {
      setBackendOk(false); setHealth(null);
      notify(e instanceof ApiError ? e.message : "Backend tidak terjangkau.", false);
    }
    try {
      const r = await api.getReviews({ status: "OPEN" }, role);
      setPendingCount(r.items.length);
    } catch { /* badge is best-effort */ }
  }, [role, notify]);

  useEffect(() => { refresh(); }, [refresh]);

  const bump = useCallback(async () => { setRefreshKey(k => k + 1); await refresh(); }, [refresh]);

  async function resetDemo() {
    setResetting(true);
    try {
      await api.resetBalance(true, role);
      notify("Demo direset penuh: saldo Rp 5.000.000, bukti & antrean demo di-seed ulang.");
      await bump();
    } catch (e) { notify(e instanceof ApiError ? e.message : "Reset demo gagal — backend belum jalan?", false); }
    finally { setResetting(false); }
  }

  const meta = TITLES[tab];

  return (
    <div
      className="grid min-h-[100dvh] bg-[#f3f5f9] transition-[grid-template-columns] duration-200"
      style={{ gridTemplateColumns: `${effectiveCollapsed ? 76 : 256}px minmax(0,1fr)`, transitionTimingFunction: "cubic-bezier(.23,1,.32,1)" }}
    >
      <Sidebar
        tab={tab}
        onTab={setTab}
        collapsed={effectiveCollapsed}
        onToggleCollapse={toggleCollapse}
        role={role}
        onRole={setRole}
        pendingCount={pendingCount}
        userName={me?.user?.name}
      />

      <div className="flex min-w-0 flex-col">
        <Header
          title={meta.title}
          subtitle={meta.sub}
          health={health}
          role={role}
          onRole={setRole}
          onReset={resetDemo}
          resetting={resetting}
          backendOk={backendOk}
        />

        <main className="content-in mx-auto grid w-full max-w-[1600px] flex-1 content-start gap-5 px-4 pb-12 pt-6 sm:px-7" id="konten">
          <div className="rounded-[16px] border border-[#e6e9f0] bg-white p-5 shadow-[0_1px_2px_rgba(16,24,40,0.04)]">
            <div className="text-[16px] font-bold tracking-[-0.01em] text-[#101828]">Satu jeda, sebelum uang berpindah.</div>
            <p className="mt-1 max-w-3xl text-[13px] leading-relaxed text-[#5b6476]">
              REM TANGAN menahan transfer <strong>hanya</strong> bila ada bukti kuat yang valid pada rekening tujuan — diputuskan engine deterministik, bukan LLM.
              Coba alur lengkapnya: aktifkan persetujuan sukarela → transfer ke <strong className="font-mono">8801-0003</strong> → batalkan / ajukan peninjauan → reviewer memutuskan.
            </p>
            <div className="mt-3 flex flex-wrap gap-1.5">
              <StatusPill tone="ok">Engine: 0 LLM call di jalur transfer</StatusPill>
              <StatusPill tone="info">AI Agent: async, trace terlihat penuh</StatusPill>
              <StatusPill tone="warn">HELD ≠ ditolak · saldo 100% utuh</StatusPill>
              <StatusPill tone="neutral">NORMAL ≠ jaminan keamanan absolut</StatusPill>
            </div>
          </div>

          {!backendOk && (
            <div className="flex items-start gap-3 rounded-[16px] border border-[#e6e9f0] bg-[#fdecea] p-4 text-[13px] text-[#101828]">
              <TriangleAlert className="mt-0.5 h-5 w-5 shrink-0 text-[#d23a2e]" />
              <div>
                <strong>Backend belum terjangkau.</strong> Frontend tetap bisa dijelajahi, tetapi data kosong sampai API di <code className="rounded bg-white px-1">{api.base}</code> berjalan. Jalankan backend FastAPI, lalu tekan Reset Demo / muat ulang halaman.
                <div className="mt-2"><button onClick={refresh} className="inline-flex h-[34px] items-center rounded-[10px] bg-[#0a66c2] px-3 text-[12.5px] font-bold text-white hover:bg-[#08559f]">Coba Sambungkan Lagi</button></div>
              </div>
            </div>
          )}

          {tab === "mobile" && <MobileBankingTab me={me} role={role} onRefresh={bump} notify={notify} />}
          {tab === "reviewer" && <ReviewerConsoleTab role={role} onSwitchRole={setRole} notify={notify} refreshKey={refreshKey} />}
          {tab === "agent" && <AgentLabTab role={role} notify={notify} onDone={() => { setRefreshKey(k => k + 1); }} />}
          {tab === "audit" && <AuditArchitectureTab role={role} notify={notify} refreshKey={refreshKey} />}

          <footer className="mt-2 flex flex-wrap items-center gap-2 border-t border-[#e6e9f0] pt-4 text-[11px] text-[#8790a2]">
            <Shield className="h-3.5 w-3.5 text-[#0a66c2]" />
            <span>REM TANGAN — demo edukasi 100% sintetis · bukan layanan perbankan nyata · tanpa klaim penyembuhan kecanduan · “NORMAL” bukan jaminan keamanan absolut.</span>
          </footer>
        </main>
      </div>

      {toast && (
        <div key={toast.id} className={cn("fixed bottom-4 right-4 z-[60] flex max-w-sm items-start gap-2 rounded-[16px] border border-[#e6e9f0] bg-white p-4 shadow-[0_12px_32px_rgba(16,24,40,0.12),0_0_0_1px_rgba(16,24,40,0.05)]", toast.ok ? "text-[#101828]" : "text-[#101828]")} role="status">
          {toast.ok ? <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-[#0f9a5a]" /> : <TriangleAlert className="mt-0.5 h-5 w-5 shrink-0 text-[#d23a2e]" />}
          <span className="text-[13px] leading-snug text-[#5b6476]">{toast.msg}</span>
        </div>
      )}
    </div>
  );
}
