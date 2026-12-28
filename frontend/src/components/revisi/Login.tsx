"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { ArrowRight, Eye, EyeOff, Moon, Sun, TriangleAlert } from "lucide-react";
import type { DemoLogin, Session } from "@/lib/types";
import { api, ApiError } from "@/lib/api";
import { roleLabel } from "@/lib/format";
import { cn } from "@/lib/utils";
import { BrakeMark } from "./Brake";
import { Button, Field, Note, Panel, inputCls } from "./ui";

const field = cn(inputCls, "min-h-12 sm:text-[15px]");

/** Halaman masuk dengan identitas papan rambu stasiun: konsol hitam, putih hangat, dan garis tegas. */
export default function Login({ expired, theme, onToggleTheme, onLogin }: {
  /** Bernilai benar jika pengguna kembali ke sini karena sesinya habis. */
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
    <div className="flex min-h-[calc(100dvh-var(--bar-h))] flex-col bg-page">
      <header className="on-console bg-console text-console-ink">
        <div className="mx-auto flex w-full max-w-[1040px] items-center gap-3 px-4 py-3.5 sm:px-8">
          <BrakeMark className="h-8 w-8 flex-none" />
          <div className="min-w-0 flex-1">
            <span className="font-display block text-[22px] leading-6 tracking-[0.08em]">REM TANGAN</span>
            <p className="truncate text-[12px] text-console-ink-2">Jeda sukarela sebelum transfer terkirim</p>
          </div>
          <button
            type="button"
            onClick={onToggleTheme}
            aria-label={theme === "dark" ? "Ganti ke mode terang" : "Ganti ke mode gelap"}
            title={theme === "dark" ? "Mode terang" : "Mode gelap"}
            className="grid h-10 w-10 flex-none place-items-center rounded-lg border-[1.5px] border-console-line text-console-ink transition-colors hover:border-console-ink hover:bg-console-2"
          >
            {theme === "dark" ? <Sun className="h-[18px] w-[18px]" /> : <Moon className="h-[18px] w-[18px]" />}
          </button>
        </div>
      </header>

      <main className="mx-auto grid w-full max-w-[1040px] flex-1 items-start gap-8 px-4 py-8 sm:px-8 sm:py-12 lg:grid-cols-[minmax(0,420px)_minmax(0,1fr)] lg:gap-12">
        <div>
          <p className="eyebrow text-ink-2">Akses demo</p>
          <h1 className="font-display mt-1 text-[34px] leading-9 text-ink">Masuk ke akun</h1>
          <p className="mt-1.5 text-[14px] text-ink-2">
            {expired
              ? <span role="status" className="font-semibold text-ink">Sesimu sudah habis. Silakan masuk lagi.</span>
              : "Sesi disimpan per tab browser, jadi akun pengguna dan admin bisa dibuka berdampingan."}
          </p>

          <Panel className="mt-5 border-[1.5px] border-ink p-5 sm:p-6">
            <form ref={formRef} onSubmit={submit} noValidate className="grid gap-4">
              {errors.form && (
                <Note tone="bad" icon={<TriangleAlert className="h-[18px] w-[18px]" />}>
                  <p role="alert" className="self-center font-medium">{errors.form}</p>
                </Note>
              )}
              <Field label="Email" error={errors.email}>
                {f => (
                  <input
                    {...f}
                    name="email"
                    type="email"
                    autoComplete="username"
                    spellCheck={false}
                    placeholder="nama@example.test"
                    className={field}
                    value={email}
                    onChange={e => { setEmail(e.target.value); setErrors({}); }}
                  />
                )}
              </Field>
              <Field label="Kata sandi" error={errors.password}>
                {f => (
                  <div className="relative">
                    <input
                      {...f}
                      name="password"
                      type={visible ? "text" : "password"}
                      autoComplete="current-password"
                      placeholder="Masukkan kata sandi"
                      className={cn(field, "pe-12")}
                      value={password}
                      onChange={e => { setPassword(e.target.value); setErrors({}); }}
                    />
                    <button
                      type="button"
                      onClick={() => setVisible(v => !v)}
                      aria-label={visible ? "Sembunyikan kata sandi" : "Tampilkan kata sandi"}
                      className="absolute end-1 top-1/2 grid h-10 w-10 -translate-y-1/2 place-items-center rounded-lg text-ink-3 transition-colors hover:text-ink"
                    >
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

        <section aria-labelledby="akun-contoh" className="lg:pt-8">
          <div className="flex flex-wrap items-baseline justify-between gap-2 border-b-[1.5px] border-ink pb-2.5">
            <h2 id="akun-contoh" className="font-display text-[22px] leading-7 text-ink">Akun contoh</h2>
            <span className="text-[12.5px] text-ink-2">Semua data di sini fiktif</span>
          </div>
          <p className="mt-2.5 text-[13.5px] text-ink-2">Pilih satu akun di bawah untuk langsung mencoba tanpa mengetik email dan sandi.</p>

          {offline ? (
            <Panel className="mt-4">
              <p className="font-semibold text-bad">Server belum tersambung.</p>
              <p className="mt-1 text-[13px] text-ink-2">Pastikan backend sudah berjalan di localhost port 8000.</p>
              <Button size="sm" variant="primary" onClick={load} className="mt-3">Coba sambungkan lagi</Button>
            </Panel>
          ) : (
            <ul className="mt-4 grid gap-2.5">
              {accounts.map((a, idx) => {
                const isAdmin = a.role !== "END_USER";
                const badgeColor = isAdmin ? "bg-route-3" : idx === 0 ? "bg-route-1" : "bg-route-2";
                return (
                  <li key={a.email}>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => { setEmail(a.email); setPassword(a.password); logIn(a.email, a.password); }}
                      className="group flex w-full items-center gap-3.5 rounded-lg border-[1.5px] border-line bg-surface px-4 py-3.5 text-start transition-[border-color,background-color] duration-150 hover:border-ink hover:bg-surface-tint disabled:opacity-60"
                    >
                      <span aria-hidden="true" className={cn("grid h-8 w-8 flex-none place-items-center rounded-full font-display text-[16px] leading-none text-white", badgeColor)}>
                        {idx + 1}
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block font-bold text-ink">{a.name}</span>
                        <span className="block text-[13px] text-ink-2">{a.note}</span>
                        <span className="mt-0.5 block font-mono text-[11.5px] text-ink-3">{a.email}</span>
                      </span>
                      <span className="flex flex-none items-center gap-1.5 rounded border-[1.5px] border-line bg-surface-tint px-2.5 py-1 text-[12px] font-bold text-ink transition-colors group-hover:border-ink group-hover:bg-surface">
                        {roleLabel(a.role)}
                        <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" />
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}

          <p className="mt-5 text-[12.5px] leading-5 text-ink-3">
            Simulasi edukasi, bukan layanan bank sungguhan. Pemisahan peran dijaga langsung oleh server lewat token sesi.
          </p>
        </section>
      </main>
    </div>
  );
}
