"use client";
import { useEffect, useState } from "react";
import type { Protection, Role } from "@/lib/types";
import { api, ApiError } from "@/lib/api";
import { formatDateTime, formatDelay } from "@/lib/format";
import { cn } from "@/lib/utils";
import { Button, Panel, PanelHeader, Segmented } from "./ui";

const DELAYS = [15, 300, 900, 86400];

/** Perlindungan sukarela: nyala atau mati, lama jeda, dan persetujuan. */
export default function ProtectionPanel({ protection, role, onSaved, notify }: {
  protection: Protection | undefined; role: Role; onSaved: () => Promise<void>; notify: (m: string, ok?: boolean) => void;
}) {
  const [enabled, setEnabled] = useState(true);
  const [delay, setDelay] = useState(15);
  const [consent, setConsent] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!protection) return;
    setEnabled(protection.is_enabled); setDelay(protection.delay_seconds); setConsent(protection.consent_accepted); setError(null);
  }, [protection]);

  const changed = !!protection && (enabled !== protection.is_enabled || delay !== protection.delay_seconds || consent !== protection.consent_accepted);

  async function save() {
    if (enabled && !consent) { setError("Centang persetujuan dulu untuk menyalakan perlindungan."); document.getElementById("persetujuan")?.focus(); return; }
    setSaving(true); setError(null);
    try {
      await api.updateProtection({ is_enabled: enabled, delay_seconds: delay, consent_accepted: consent }, role);
      notify(enabled ? `Perlindungan nyala dengan jeda ${formatDelay(delay)}.` : "Perlindungan dimatikan.");
      await onSaved();
    } catch (e) { notify(e instanceof ApiError ? e.message : "Pengaturan gagal disimpan. Coba lagi.", false); }
    finally { setSaving(false); }
  }

  return (
    <Panel>
      <PanelHeader
        title={<span id="judul-perlindungan">Perlindungan sukarela</span>}
        sub="Beri jeda sebelum uang terkirim ke tujuan yang punya bukti kuat"
        action={
          <button type="button" role="switch" aria-checked={enabled} aria-labelledby="judul-perlindungan" onClick={() => { setEnabled(v => !v); setError(null); }}
            className={cn("relative h-7 w-12 flex-none rounded-full border transition-colors duration-150 before:absolute before:-inset-2 before:content-['']", enabled ? "border-ink bg-ink" : "border-control bg-surface")}>
            <span className={cn("absolute start-[3px] top-[3px] h-5 w-5 rounded-full transition-[transform,background-color] duration-150 ease-out", enabled ? "translate-x-5 bg-white" : "bg-control")} />
          </button>
        }
      />
      <div className={cn(!enabled && "text-ink-3")}>
        <p className="mb-2 text-[13px] font-medium">Lama jeda</p>
        <Segmented label="Lama jeda" value={String(delay)} onChange={v => setDelay(Number(v))} options={DELAYS.map(s => ({ value: String(s), label: formatDelay(s) }))} />
      </div>
      <label className="mt-5 flex cursor-pointer items-start gap-3">
        <input id="persetujuan" type="checkbox" checked={consent} onChange={e => { setConsent(e.target.checked); setError(null); }} aria-invalid={error ? true : undefined} aria-describedby={error ? "persetujuan-error" : undefined} className="mt-0.5 h-[18px] w-[18px] flex-none accent-ink" />
        <span className="text-ink-2">Aku setuju transferku bisa ditahan sebentar. Ini pilihanku sendiri dan bisa kumatikan kapan saja.</span>
      </label>
      {error && <p id="persetujuan-error" role="alert" className="mt-2 text-[13px] text-bad">{error}</p>}
      <div className="mt-5 flex flex-wrap items-center gap-x-4 gap-y-2">
        <Button disabled={saving} onClick={save}>{saving ? "Menyimpan…" : "Simpan perlindungan"}</Button>
        <span className="text-[13px] text-ink-3">
          {changed ? "Perubahan belum disimpan" : protection?.consent_accepted_at ? `Disetujui ${formatDateTime(protection.consent_accepted_at)}` : ""}
        </span>
      </div>
    </Panel>
  );
}
