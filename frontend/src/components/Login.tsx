"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { ArrowRight, Eye, EyeOff, TriangleAlert } from "lucide-react";
import type { DemoLogin, Session } from "@/lib/types";
import { api, ApiError } from "@/lib/api";
import { roleLabel } from "@/lib/format";
import { cn } from "@/lib/utils";
import { BrakeMark } from "./Brake";
import ThemeToggle from "./ThemeToggle";
import { Button, Field, Note, Panel, inputCls } from "./ui";

const field = cn(inputCls, "min-h-12 sm:text-[15px]");

/** Halaman masuk: editorial hangat dengan papan arang tegas, nol gradien SaaS ungu. */
export default function Login({ expired, theme, onToggleTheme, onLogin }: {
  expired: boolean; theme: "light" | "dark"; onToggleTheme: () => void; onLogin: (s: Session) => void;
}) {
  const [accounts, setAccounts] = useState<DemoLogin[]>([]);
  const [offline, setOffline] = useState(false);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [visible, setVisible] = useState(false);
  const [errors, setErrors] = useState<{ email?: string; password?: string; form?: string }>({});
  const [busy, setBusy] = useState(false);
  const formRef = useRef<HTMLFormElement>(null);

  const load = useCallback(async () => {
    try { setAccounts(await api.demoAccounts()); setOffline(false); }
    catch { setOffline(true); }
  }, []);
  useEffect(() => { document.title = "Masuk | REM TANGAN"; load(); }, [load]);

  const focus = (name: string) => formRef.current?.querySelector<HTMLElement>(`[name="${name}"]`)?.focus();

  async function logIn(email: string, password: string) {
    setErrors({}); setBusy(true);
    try { onLogin(await api.login(email, password)); }
    catch (e) {
      setErrors({ form: e instanceof ApiError ? e.message : "Belum bisa masuk. Coba lagi sebentar." });
      setBusy(false);
      focus("password");
    }
  }

  function submit(e: React.FormEvent) {
    e.preventDefault();
    const problems = {
      email: email.trim() ? undefined : "Isi email terlebih dulu.",
      password: password ? undefined : "Isi kata sandi terlebih dulu.",
    };
    if (problems.email || problems.password) { setErrors(problems); focus(problems.email ? "email" : "password"); return; }
    logIn(email, password);
  }

  return (
    <div className="flex min-h-[100dvh] flex-col bg-page">
      <header className="on-console bg-console text-console-ink">
        <div className="mx-auto flex w-full max-w-[1120px] items-center gap-3 px-4 py-3.5 sm:px-8">
          <BrakeMark className="h-8 w-8 flex-none" />
          <div className="min-w-0 flex-1">
            <span className="font-sign block text-[22px] leading-6 tracking-[0.06em]">REM TANGAN</span>
            <p className="truncate text-[12px] text-console-ink-2">Jeda sukarela sebelum transfer terkirim</p>
          </div>
          <ThemeToggle theme={theme} onToggle={onToggleTheme} />
        </div>
      </header>

      <main className="mx-auto grid w-full max-w-[1120px] flex-1 items-stretch gap-6 px-4 py-8 sm:px-8 sm:py-12 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.02fr)] lg:gap-8">
        <div className="flex flex-col gap-5">
          <div className="on-console rounded-2xl bg-console px-6 py-7 text-console-ink sm:px-8 sm:py-8">
            <h1 className="text-[30px] font-bold leading-[1.15] tracking-[-0.03em] sm:text-[34px]">
              Ruang untuk berpikir.<br />Kendali tetap milikmu.
            </h1>
            <p className="mt-3 max-w-[42ch] text-[14.5px] leading-6 text-console-ink-2">
              Transfer berhenti sebentar jika tujuannya punya bukti kuat, sesuai pilihan yang kamu nyalakan sendiri.
            </p>
          </div>

          <Panel className="flex-1 p-5 sm:p-6">
            <h2 className="text-[20px] font-bold leading-7 tracking-[-0.02em] text-ink">Masuk ke akun</h2>
            <p className="mt-1 text-[13.5px] text-ink-2">
              {expired
                ? <span role="status" className="font-semibold text-ink">Sesimu sudah habis. Silakan masuk lagi.</span>
                : "Sesi tersimpan per tab, jadi akun pengguna dan admin bisa dibuka berdampingan."}
            </p>

            <form ref={formRef} onSubmit={submit} noValidate className="mt-5 grid gap-4">
              {errors.form && (
                <Note tone="bad" icon={<TriangleAlert className="h-[18px] w-[18px]" />}>
                  <p role="alert" className="self-center font-medium">{errors.form}</p>
                </Note>
              )}
              <Field label="Email" error={errors.email}>
                {f => (
                  <input {...f} name="email" type="email" autoComplete="username" spellCheck={false} placeholder="nama@example.test" className={field}
                    value={email} onChange={e => { setEmail(e.target.value); setErrors({}); }} />
                )}
              </Field>
              <Field label="Kata sandi" error={errors.password}>
                {f => (
                  <div className="relative">
                    <input {...f} name="password" type={visible ? "text" : "password"} autoComplete="current-password" placeholder="Masukkan kata sandi" className={cn(field, "pe-12")}
                      value={password} onChange={e => { setPassword(e.target.value); setErrors({}); }} />
                    <button type="button" onClick={() => setVisible(v => !v)} aria-label={visible ? "Sembunyikan kata sandi" : "Tampilkan kata sandi"}
                      className="absolute end-1 top-1/2 grid h-10 w-10 -translate-y-1/2 place-items-center rounded-lg text-ink-3 transition-colors hover:text-ink">
                      {visible ? <EyeOff className="h-[18px] w-[18px]" /> : <Eye className="h-[18px] w-[18px]" />}
                    </button>
                  </div>
                )}
              </Field>
              <Button type="submit" variant="primary" size="lg" disabled={busy} className="mt-1 w-full">
                {busy ? "Sedang masuk…" : "Masuk"}
              </Button>
            </form>
          </Panel>
        </div>

        <Panel className="flex flex-col p-5 sm:p-7">
          <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-line pb-4">
            <h2 id="akun-contoh" className="text-[20px] font-bold leading-7 tracking-[-0.02em] text-ink">Akun contoh</h2>
            <span className="text-[12.5px] text-ink-3">Semua data di sini fiktif</span>
          </div>
          <p className="mt-3 text-[14px] leading-6 text-ink-2">
            Pilih satu akun di bawah untuk langsung mencoba tanpa mengetik email dan kata sandi.
          </p>

          {offline ? (
            <div className="mt-5 rounded-xl border border-bad-line bg-bad-soft p-4">
              <p className="font-semibold text-bad">Server belum tersambung.</p>
              <p className="mt-1 text-[13.5px] text-ink-2">Server mungkin sedang bangun atau sementara tidak terjangkau. Tunggu sebentar, lalu coba lagi.</p>
              <Button size="sm" variant="primary" onClick={load} className="mt-3">Coba sambungkan lagi</Button>
            </div>
          ) : (
            <ul className="mt-5 divide-y divide-line-subtle border-y border-line-subtle">
              {accounts.map((a, idx) => {
                const isAdmin = a.role !== "END_USER";
                const badgeColor = isAdmin ? "bg-route-3" : idx === 0 ? "bg-route-1" : "bg-route-2";
                return (
                  <li key={a.email}>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => { setEmail(a.email); setPassword(a.password); logIn(a.email, a.password); }}
                      className="group flex w-full items-center gap-3.5 py-4 text-start transition-colors hover:bg-surface-tint disabled:opacity-60 sm:px-2 sm:-mx-2 sm:w-[calc(100%+16px)] sm:rounded-xl"
                    >
                      <span aria-hidden="true" className={cn("font-sign grid h-9 w-9 flex-none place-items-center rounded-full text-[15px] leading-none text-white", badgeColor)}>
                        {idx + 1}
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block text-[15px] font-bold text-ink">{a.name}</span>
                        <span className="block text-[13px] text-ink-2">{a.note}</span>
                        <span className="mt-0.5 block font-mono text-[11.5px] text-ink-3">{a.email}</span>
                      </span>
                      <span className="flex flex-none items-center gap-1.5 rounded-lg border border-line bg-surface-tint px-2.5 py-1.5 text-[12.5px] font-semibold text-ink transition-colors group-hover:border-ink">
                        {roleLabel(a.role)}
                        <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" />
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}

          <p className="mt-auto pt-6 text-[13px] leading-5 text-ink-3">
            Simulasi edukasi, bukan layanan bank sungguhan. Pemisahan peran dijaga langsung oleh server lewat token sesi.
          </p>
        </Panel>
      </main>
    </div>
  );
}
