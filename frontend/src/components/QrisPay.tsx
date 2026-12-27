"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import type { AgentTarget, Role } from "@/lib/types";
import { api } from "@/lib/api";
import { cn } from "@/lib/utils";
import { AmountField, Button, EmptyState, Field, inputCls } from "./ui";

const SIZE = 25;
const CORNERS = [[0, 0], [SIZE - 7, 0], [0, SIZE - 7]];

/** Pola kotak acak dari teks. Cuma gambar: tidak menyimpan data apa pun, jadi tidak bisa dipindai. */
function dots(seed: string) {
  let n = 7;
  for (const c of seed) n = (n * 31 + c.charCodeAt(0)) >>> 0;
  let path = "";
  for (let y = 0; y < SIZE; y++) for (let x = 0; x < SIZE; x++) {
    n = (Math.imul(n, 1664525) + 1013904223) >>> 0;
    const corner = CORNERS.some(([cx, cy]) => x >= cx - 1 && x <= cx + 7 && y >= cy - 1 && y <= cy + 7);
    const band = y >= 10 && y <= 14;
    if (!corner && !band && n >>> 31) path += `M${x} ${y}h1v1h-1z`;
  }
  return path;
}

function FakeQr({ seed, className }: { seed: string; className?: string }) {
  return (
    <svg viewBox={`-1 -1 ${SIZE + 2} ${SIZE + 2}`} className={cn("block bg-white text-[#0f1f45]", className)} aria-hidden="true">
      <path d={dots(seed)} fill="currentColor" shapeRendering="crispEdges" />
      {CORNERS.map(([x, y]) => <g key={`${x}-${y}`} fill="currentColor"><path fillRule="evenodd" d={`M${x} ${y}h7v7h-7zM${x + 1} ${y + 1}v5h5v-5z`} /><rect x={x + 2} y={y + 2} width="3" height="3" /></g>)}
      <text x={SIZE / 2} y="13.9" textAnchor="middle" fontSize="4" fontWeight="700" fill="#1d4ed8">SIMULASI</text>
    </svg>
  );
}

/** Bayar QRIS: pilih contoh QR, isi nominal. Pengirimannya tetap lewat jalur transfer yang sama. */
export default function QrisPay({ role, sending, disabled, error, onPay, onEdit }: {
  role: Role; sending: boolean; disabled: boolean; error?: string;
  onPay: (merchantId: string, amount: number, note: string) => void; onEdit: () => void;
}) {
  const [merchants, setMerchants] = useState<AgentTarget[] | null>(null);
  const [loadError, setLoadError] = useState(false);
  const [picked, setPicked] = useState<AgentTarget | null>(null);
  const [amount, setAmount] = useState("");
  const [note, setNote] = useState("");
  const [amountError, setAmountError] = useState<string>();
  const formRef = useRef<HTMLFormElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const lastPicked = useRef<string | null>(null);

  const load = useCallback(async () => {
    setLoadError(false);
    try { setMerchants((await api.getSyntheticSources(role)).targets.filter(t => t.destination_type === "QRIS_MERCHANT")); }
    catch { setLoadError(true); }
  }, [role]);
  useEffect(() => { load(); }, [load]);

  useEffect(() => {
    if (picked) formRef.current?.querySelector<HTMLElement>('[name="nominal"]')?.focus();
    else if (lastPicked.current) listRef.current?.querySelector<HTMLElement>(`[data-id="${lastPicked.current}"]`)?.focus();
  }, [picked]);

  function pick(m: AgentTarget) { lastPicked.current = m.destination; setPicked(m); }
  function change() { setPicked(null); setAmountError(undefined); onEdit(); }

  function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!picked) return;
    if (!(Number(amount) > 0)) {
      setAmountError("Isi nominal lebih dari Rp 0.");
      formRef.current?.querySelector<HTMLElement>('[name="nominal"]')?.focus();
      return;
    }
    onPay(picked.destination, Number(amount), note);
  }

  if (!picked) {
    return (
      <div ref={listRef} className="flex flex-1 flex-col bg-surface px-5 pb-5 pt-4">
        <p className="font-semibold text-ink">Pilih contoh QR</p>
        <p className="mt-0.5 text-[12.5px] text-ink-2">Gambar simulasi fiktif, tidak bisa dipakai membayar sungguhan.</p>
        {loadError ? (
          <div className="mt-5"><EmptyState title="Contoh QR belum bisa dimuat" action={<Button size="sm" onClick={load}>Muat lagi</Button>}>Cek sambungan ke server.</EmptyState></div>
        ) : !merchants ? <p className="mt-6 text-[13px] text-ink-2">Memuat contoh QR…</p> : (
          <ul className="mt-4 grid grid-cols-2 gap-2.5">
            {merchants.map(m => (
              <li key={m.destination}>
                <button type="button" data-id={m.destination} onClick={() => pick(m)} className="flex h-full w-full flex-col items-center rounded-xl border border-line bg-surface-tint px-2.5 pb-3 pt-3 text-center transition-[border-color,background-color,box-shadow] duration-150 hover:border-accent hover:bg-accent-soft hover:shadow-ctrl">
                  <FakeQr seed={m.destination} className="w-full max-w-24 rounded-lg border border-line-subtle p-1" />
                  <span className="mt-2 max-w-full break-words text-[12.5px] font-semibold leading-[17px] text-ink">{m.name}</span>
                  <span className="mt-0.5 font-mono text-[11px] text-ink-3">{m.destination}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    );
  }

  return (
    <form ref={formRef} onSubmit={submit} noValidate className="flex flex-1 flex-col gap-4 bg-surface px-5 pb-5 pt-4">
      <div className="flex items-center gap-3 rounded-xl border border-line bg-surface-tint p-3">
        <FakeQr seed={picked.destination} className="w-[72px] flex-none rounded-lg border border-line-subtle p-1" />
        <div className="min-w-0 flex-1">
          <p className="text-[12px] font-medium text-ink-2">Bayar ke merchant</p>
          <p className="break-words font-semibold text-ink">{picked.name}</p>
          <p className="font-mono text-[12px] text-ink-2">{picked.destination}</p>
        </div>
        <Button size="sm" variant="soft" className="self-start" onClick={change}>Ganti</Button>
      </div>
      <AmountField value={amount} error={amountError} placeholder="50.000" onChange={v => { setAmount(v); setAmountError(undefined); onEdit(); }} />
      <Field label="Catatan (opsional)">
        {f => <input {...f} name="catatan" autoComplete="off" placeholder="Belanja mingguan" maxLength={140} className={inputCls} value={note} onChange={e => setNote(e.target.value)} />}
      </Field>
      <div className="mt-auto pt-2">
        {error && <p role="alert" className="mb-3 rounded-xl border border-bad-line bg-bad-soft px-3 py-2 text-[13px] text-bad">{error}</p>}
        <Button type="submit" variant="primary" size="lg" disabled={sending || disabled} className="w-full">{sending ? "Membayar…" : "Bayar"}</Button>
      </div>
    </form>
  );
}
