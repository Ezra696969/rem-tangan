"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { Smartphone, UserCheck, Bot, ScrollText, CheckCircle2, TriangleAlert, Shield } from "lucide-react";
import Header from "@/components/Header";
import MobileBankingTab from "@/components/MobileBankingTab";
import ReviewerConsoleTab from "@/components/ReviewerConsoleTab";
import AgentLabTab from "@/components/AgentLabTab";
import AuditArchitectureTab from "@/components/AuditArchitectureTab";
import type { Health, MeAccount, Role } from "@/lib/types";
import { api, ApiError } from "@/lib/api";
import { cn } from "@/lib/utils";

type TabId = "mobile" | "reviewer" | "agent" | "audit";
const TABS: { id: TabId; label: string; sub: string; icon: React.ReactNode }[] = [
  { id: "mobile", label: "Mobile Banking", sub: "End-User · consent & transfer", icon: <Smartphone className="h-4 w-4" /> },
  { id: "reviewer", label: "Reviewer Console", sub: "HITL · antrean & bukti", icon: <UserCheck className="h-4 w-4" /> },
  { id: "agent", label: "AI Evidence Agent", sub: "Sumber sintetis & trace", icon: <Bot className="h-4 w-4" /> },
  { id: "audit", label: "Audit & Arsitektur", sub: "Log append-only", icon: <ScrollText className="h-4 w-4" /> },
];

export default function Page() {
  const [tab, setTab] = useState<TabId>("mobile");
  const [role, setRoleState] = useState<Role>("END_USER");
  const [health, setHealth] = useState<Health | null>(null);
  const [backendOk, setBackendOk] = useState(false);
  const [me, setMe] = useState<MeAccount | null>(null);
  const [resetting, setResetting] = useState(false);
  const [refreshKey, setRefreshKey] = useState(0);
  const [toast, setToast] = useState<{ msg: string; ok: boolean; id: number } | null>(null);
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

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

  return (
    <div className="min-h-screen bg-[#F6F8FB]">
      <Header health={health} role={role} onRole={setRole} onReset={resetDemo} resetting={resetting} backendOk={backendOk} />

      <div className="mx-auto max-w-7xl px-4 pb-16 pt-5">
        <div className="mb-5 rounded-2xl border border-[#E2E8F0] bg-white p-5">
          <h1 className="text-xl font-extrabold tracking-tight text-[#0F172A]">Satu jeda, sebelum uang berpindah.</h1>
          <p className="mt-1 max-w-3xl text-sm leading-relaxed text-slate-600">
            REM TANGAN menahan transfer <strong>hanya</strong> bila ada bukti kuat yang valid pada rekening tujuan — diputuskan engine deterministik, bukan LLM.
            Coba alur lengkapnya: aktifkan persetujuan sukarela → transfer ke <strong className="font-mono">8801-0003</strong> → batalkan / ajukan peninjauan → reviewer memutuskan.
          </p>
          <div className="mt-3 flex flex-wrap gap-2 text-[11px] font-semibold">
            <span className="rounded-full bg-teal-50 px-2.5 py-1 text-teal-800">Engine: 0 LLM call di jalur transfer</span>
            <span className="rounded-full bg-blue-50 px-2.5 py-1 text-blue-800">AI Agent: async, trace terlihat penuh</span>
            <span className="rounded-full bg-amber-50 px-2.5 py-1 text-amber-800">HELD ≠ ditolak · saldo 100% utuh</span>
            <span className="rounded-full bg-emerald-50 px-2.5 py-1 text-emerald-800">NORMAL ≠ jaminan keamanan absolut</span>
          </div>
        </div>

        <nav className="mb-5 grid grid-cols-2 gap-2 lg:grid-cols-4" aria-label="Tab utama">
          {TABS.map(t => (
            <button key={t.id} onClick={() => setTab(t.id)}
              className={cn("rounded-2xl border p-4 text-left transition", tab === t.id ? "border-[#0F766E] bg-[#0F766E] text-white shadow-md" : "border-[#E2E8F0] bg-white hover:border-[#0F766E] hover:shadow-sm")}>
              <span className="flex items-center gap-2 font-bold">{t.icon}{t.label}</span>
              <span className={cn("mt-0.5 block text-[11px]", tab === t.id ? "text-teal-100" : "text-slate-400")}>{t.sub}</span>
            </button>
          ))}
        </nav>

        {!backendOk && (
          <div className="mb-5 flex items-start gap-3 rounded-2xl border border-red-200 bg-red-50 p-4 text-sm text-red-800">
            <TriangleAlert className="mt-0.5 h-5 w-5 shrink-0" />
            <div><strong>Backend belum terjangkau.</strong> Frontend tetap bisa dijelajahi, tetapi data kosong sampai API di <code className="rounded bg-white px-1">{api.base}</code> berjalan. Jalankan backend FastAPI, lalu tekan Reset Demo / muat ulang halaman.<div className="mt-2"><button onClick={refresh} className="rounded-lg bg-[#B91C1C] px-3 py-1.5 text-xs font-bold text-white">Coba Sambungkan Lagi</button></div></div>
          </div>
        )}

        {tab === "mobile" && <MobileBankingTab me={me} role={role} onRefresh={bump} notify={notify} />}
        {tab === "reviewer" && <ReviewerConsoleTab role={role} onSwitchRole={setRole} notify={notify} refreshKey={refreshKey} />}
        {tab === "agent" && <AgentLabTab role={role} notify={notify} onDone={() => { setRefreshKey(k => k + 1); }} />}
        {tab === "audit" && <AuditArchitectureTab role={role} notify={notify} refreshKey={refreshKey} />}

        <footer className="mt-10 flex flex-wrap items-center gap-2 border-t border-[#E2E8F0] pt-4 text-[11px] text-slate-400">
          <Shield className="h-3.5 w-3.5 text-[#0F766E]" />
          <span>REM TANGAN — demo edukasi 100% sintetis · bukan layanan perbankan nyata · tanpa klaim penyembuhan kecanduan · “NORMAL” bukan jaminan keamanan absolut.</span>
        </footer>
      </div>

      {toast && (
        <div key={toast.id} className={cn("fixed bottom-4 right-4 z-[60] flex max-w-sm items-start gap-2 rounded-2xl border p-4 shadow-xl", toast.ok ? "border-emerald-200 bg-emerald-50 text-emerald-900" : "border-red-200 bg-red-50 text-red-900")} role="status">
          {toast.ok ? <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0" /> : <TriangleAlert className="mt-0.5 h-5 w-5 shrink-0" />}
          <span className="text-sm leading-snug">{toast.msg}</span>
        </div>
      )}
    </div>
  );
}
