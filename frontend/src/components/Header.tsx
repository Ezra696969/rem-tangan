"use client";
import { useState } from "react";
import { RotateCcw } from "lucide-react";
import type { Role } from "@/lib/types";
import { Button, Modal, Segmented } from "./ui";

const ROLES: { value: Role; label: string }[] = [
  { value: "END_USER", label: "Pengguna" }, { value: "REVIEWER", label: "Peninjau" }, { value: "ADMIN", label: "Admin" },
];

export default function Header({ title, subtitle, role, onRole, onReset, resetting, headingRef }: {
  title: string; subtitle: string; role: Role; onRole: (r: Role) => void; onReset: () => Promise<void>; resetting: boolean; headingRef: React.Ref<HTMLHeadingElement>;
}) {
  const [confirming, setConfirming] = useState(false);
  return (
    <header className="border-b border-line bg-surface md:sticky md:top-0 md:z-20">
      <div className="mx-auto flex w-full max-w-[1360px] flex-wrap items-center gap-x-6 gap-y-3 px-4 py-3 sm:px-8">
        <div className="min-w-0 flex-1 basis-56">
          <h1 ref={headingRef} tabIndex={-1} className="text-[20px] font-semibold leading-7">{title}</h1>
          <p className="text-[13px] text-ink-2">{subtitle}</p>
        </div>
        <div className="flex flex-1 items-center gap-3 sm:flex-none">
          <span className="hidden text-[13px] text-ink-2 xl:inline" aria-hidden="true">Lihat sebagai</span>
          <Segmented<Role> label="Lihat sebagai" value={role} onChange={onRole} options={ROLES} className="flex-1" />
          <Button variant="secondary" onClick={() => setConfirming(true)} disabled={resetting} aria-label="Reset demo" className="px-3">
            <RotateCcw className="h-4 w-4" /><span className="hidden sm:inline">Reset demo</span>
          </Button>
        </div>
      </div>
      {confirming && (
        <Modal title="Reset demo?" onClose={() => setConfirming(false)}>
          <p className="text-ink-2">Semua transfer, keputusan peninjau, dan usulan AI yang dibuat selama demo akan hilang. Saldo kembali ke Rp 5.000.000.</p>
          <div className="mt-6 flex flex-wrap gap-3">
            <Button variant="dangerSolid" disabled={resetting} onClick={async () => { await onReset(); setConfirming(false); }}>{resetting ? "Mereset…" : "Reset demo"}</Button>
            <Button onClick={() => setConfirming(false)}>Batal</Button>
          </div>
        </Modal>
      )}
    </header>
  );
}
