import { cn } from "@/lib/utils";
import { Button } from "./ui";

const STEPS = ["Pilih tujuan", "AI cari bukti", "Kamu putuskan"];

/** Panduan tiga langkah. `now`: langkah (mulai dari 0) yang dikerjakan di layar ini. */
export default function Guide({ now, onClose }: { now: number[]; onClose: () => void }) {
  return (
    <section aria-label="Cara kerja" className="mb-[22px] flex flex-col items-start gap-x-7 gap-y-1 rounded-[14px] bg-surface/70 px-5 py-3.5 text-[15px] md:flex-row md:items-center">
      <ol className="flex flex-1 flex-col gap-x-7 gap-y-2 md:flex-row">
        {STEPS.map((step, i) => (
          <li key={step} aria-current={now.includes(i) ? "step" : undefined} className={cn("text-ink-2", now.includes(i) && "font-semibold text-ink")}>
            <span className="font-bold text-accent">{i + 1}.</span> {step}
          </li>
        ))}
      </ol>
      <Button id="tutup-panduan" variant="link" onClick={onClose} className="text-[15px]">Mengerti</Button>
    </section>
  );
}
