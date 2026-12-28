"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { Eye, EyeOff, Moon, Sun, TriangleAlert } from "lucide-react";
import type { DemoLogin, Session } from "@/lib/types";
import { api, ApiError } from "@/lib/api";
import { roleLabel } from "@/lib/format";
import { cn } from "@/lib/utils";
import { BrakeMark } from "./Brake";
import { Button, Field, Note, Panel, inputCls } from "./ui";

const field = cn(inputCls, "min-h-12 sm:text-[15px]");

export default function Login({ expired, theme, onToggleTheme, onLogin }: {
  /** Benar kalau pengguna terlempar ke sini karena sesinya habis. */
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
      setErrors({ form: e instanceof ApiError ? e.message : "Belum bisa masuk. Coba lagi." });
      setBusy(false);
      focus("password");
    }
  }

  function submit(e: React.FormEvent) {
    e.preventDefault();
    const problems = { email: email.trim() ? undefined : "Isi emailnya dulu.", password: password ? undefined : "Isi kata sandinya dulu." };
    if (problems.email || problems.password) { setErrors(problems); focus(problems.email ? "email" : "password"); return; }
    logIn(email, password);
  }

  return (
    <div className="wash flex min-h-[calc(100dvh-var(--bar-h))] flex-col px-4 pb-12">
      <header className="mx-auto flex w-full max-w-[1080px] items-center gap-2.5 pt-6 sm:px-4">
        <BrakeMark className="h-9 w-9 flex-none rounded-[10px] shadow-ctrl" />
        <span className="flex-1 text-[15px] font-bold text-ink">REM TANGAN</span>
        <button type="button" onClick={onToggleTheme} aria-label={theme === "dark" ? "Ganti ke mode terang" : "Ganti ke mode gelap"}
          className="grid h-10 w-10 flex-none place-items-center rounded-xl border border-line bg-surface text-ink-2 transition-colors hover:bg-raised hover:text-accent">
          {theme === "dark" ? <Sun className="h-[18px] w-[18px]" /> : <Moon className="h-[18px] w-[18px]" />}
        </button>
      </header>

      <main className="mx-auto mt-8 w-full max-w-[440px] text-[15px] leading-[1.5] sm:mt-14">
        <h1 className="text-[25px] font-bold leading-8 tracking-[-0.02em] text-ink">Masuk</h1>
        {expired && <p role="status" className="mt-1 text-ink">Sesimu sudah habis. Masuk lagi.</p>}

        <Panel className="mt-[22px] rounded-[18px] sm:p-[26px]">
          <form ref={formRef} onSubmit={submit} noValidate className="grid gap-4">
            {errors.form && <Note tone="bad" icon={<TriangleAlert className="h-[18px] w-[18px]" />}><p role="alert" className="self-center">{errors.form}</p></Note>}
            <Field label="Email" error={errors.email}>
              {f => <input {...f} name="email" type="email" autoComplete="username" spellCheck={false} className={field} value={email} onChange={e => { setEmail(e.target.value); setErrors({}); }} />}
            </Field>
            <Field label="Kata sandi" error={errors.password}>
              {f => (
                <div className="relative">
                  <input {...f} name="password" type={visible ? "text" : "password"} autoComplete="current-password" className={cn(field, "pe-12")} value={password} onChange={e => { setPassword(e.target.value); setErrors({}); }} />
                  <button type="button" onClick={() => setVisible(v => !v)} aria-label={visible ? "Sembunyikan kata sandi" : "Tampilkan kata sandi"}
                    className="absolute end-1 top-1/2 grid h-10 w-10 -translate-y-1/2 place-items-center rounded-lg text-ink-3 transition-colors hover:text-ink">
                    {visible ? <EyeOff className="h-[18px] w-[18px]" /> : <Eye className="h-[18px] w-[18px]" />}
                  </button>
                </div>
              )}
            </Field>
            <Button type="submit" variant="primary" size="lg" disabled={busy} className="mt-1 w-full">{busy ? "Masuk…" : "Masuk"}</Button>
          </form>
        </Panel>

        <section aria-labelledby="akun-contoh" className="mt-8">
          <h2 id="akun-contoh" className="font-bold text-ink">Akun contoh</h2>
          <p className="text-[13.5px] text-ink-2">Pilih satu untuk langsung masuk. Semua datanya fiktif.</p>
          {offline ? (
            <div className="mt-3">
              <p className="font-medium text-bad">Server belum tersambung.</p>
              <Button size="sm" onClick={load} className="mt-2">Sambungkan lagi</Button>
            </div>
          ) : (
            <ul className="mt-3 divide-y divide-line-subtle border-y border-line-subtle">
              {accounts.map(a => (
                <li key={a.email}>
                  <button type="button" disabled={busy} onClick={() => { setEmail(a.email); setPassword(a.password); logIn(a.email, a.password); }}
                    className="flex w-full items-center justify-between gap-4 rounded-lg px-2 py-3 text-start transition-colors hover:bg-raised disabled:opacity-60">
                    <span className="min-w-0">
                      <span className="block font-semibold text-ink">{a.name}</span>
                      <span className="block text-[13.5px] text-ink-2">{a.note}</span>
                    </span>
                    <span className="flex-none font-semibold text-accent">{roleLabel(a.role)}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>
      </main>
    </div>
  );
}
