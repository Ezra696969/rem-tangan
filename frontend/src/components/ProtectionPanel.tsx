"use client";
import { useEffect, useState } from "react";
import { Check, ShieldCheck } from "lucide-react";
import type { Protection } from "@/lib/types";
import { api, ApiError } from "@/lib/api";
import { formatDateTime, formatDelay } from "@/lib/format";
import { cn } from "@/lib/utils";
import { Button, IconTile, Panel, PanelHeader, Segmented } from "./ui";

const DELAYS = [15, 300, 900, 86400];

/** Perlindungan sukarela: nyala/mati, lama jeda, dan persetujuan. */
export default function ProtectionPanel({ protection, onSaved, notify }: {
  protection: Protection | undefined; onSaved: () => Promise<void>; notify: (m: string, ok?: boolean) => void;
}) {
  const [enabled, setEnabled] = useState(true);
  const [delay, setDelay] = useState(15);
  const [consent, setConsent] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!protection) return;
    setEnabled(protection.is_enabled);
    setDelay(protection.delay_seconds);
    setConsent(protection.consent_accepted);
    setError(null);
  }, [protection]);

  const changed = !!protection && (enabled !== protection.is_enabled || delay !== protection.delay_seconds || consent !== protection.consent_accepted);

  async function save() {
    if (enabled && !consent) {
      setError("Centang persetujuan terlebih dulu untuk menyalakan perlindungan.");
      document.getElementById("persetujuan")?.focus();
      return;
    }
    setSaving(true); setError(null);
    try {
      await api.updateProtection({ is_enabled: enabled, delay_seconds: delay, consent_accepted: consent });
      notify(enabled ? `Perlindungan aktif dengan jeda ${formatDelay(delay)}.` : "Perlindungan dimatikan.");
      await onSaved();
    } catch (e) {
      notify(e instanceof ApiError ? e.message : "Pengaturan gagal disimpan. Coba lagi.", false);
    } finally {
      setSaving(false);
    }
  }

  return (
    <Panel>
      <PanelHeader
        title={(
          <span className="flex items-center gap-2.5">
            <IconTile tone={enabled ? "ok" : "neutral"} className="h-9 w-9"><ShieldCheck className="h-[18px] w-[18px]" /></IconTile>
            <span id="judul-perlindungan">Perlindungan sukarela</span>
          </span>
        )}
        sub="Beri jeda otomatis sebelum uang terkirim ke tujuan yang punya bukti kuat."
        action={(
          <button
            type="button"
            role="switch"
            aria-checked={enabled}
            aria-labelledby="judul-perlindungan"
            onClick={() => { setEnabled(v => !v); setError(null); }}
            className={cn(
              "relative h-7 w-12 flex-none rounded-full border transition-colors duration-150 before:absolute before:-inset-2 before:content-['']",
              enabled ? "border-accent bg-accent" : "border-control bg-raised",
            )}
          >
            <span className={cn("absolute start-[3px] top-[3px] h-5 w-5 rounded-full bg-on-accent transition-transform duration-150 ease-out", enabled && "translate-x-5")} />
          </button>
        )}
      />

      <div className={cn(!enabled && "opacity-70")}>
        <p className="mb-2 text-[13px] font-semibold text-ink-2">Lama jeda</p>
        <Segmented
          label="Lama jeda"
          value={String(delay)}
          onChange={v => setDelay(Number(v))}
          className="flex"
          options={DELAYS.map(s => ({ value: String(s), label: formatDelay(s) }))}
        />
      </div>

      <label className={cn("mt-5 flex cursor-pointer items-start gap-3 rounded-xl border p-3.5 transition-colors", consent ? "border-accent-line bg-surface-tint" : "border-line bg-surface hover:border-ink/50")}>
        <input
          id="persetujuan"
          type="checkbox"
          checked={consent}
          onChange={e => { setConsent(e.target.checked); setError(null); }}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? "persetujuan-error" : undefined}
          className="mt-0.5 h-[18px] w-[18px] flex-none accent-accent"
        />
        <span className="text-[13.5px] leading-5 text-ink">Saya setuju transfer saya bisa ditahan sebentar. Ini pilihan sendiri dan bisa dimatikan kapan saja.</span>
      </label>

      {error && <p id="persetujuan-error" role="alert" className="mt-2.5 text-[13px] font-medium text-bad">{error}</p>}

      <div className="mt-5 flex flex-wrap items-center gap-x-4 gap-y-2">
        <Button variant={changed ? "primary" : "secondary"} disabled={saving} onClick={save}>
          {saving ? "Menyimpan…" : "Simpan pengaturan"}
        </Button>
        <span className="inline-flex items-center gap-1.5 text-[12.5px] text-ink-3">
          {changed
            ? "Ada perubahan belum disimpan"
            : protection?.consent_accepted_at
              ? <><Check className="h-3.5 w-3.5 text-ok" />Disetujui {formatDateTime(protection.consent_accepted_at)}</>
              : ""}
        </span>
      </div>
    </Panel>
  );
}
