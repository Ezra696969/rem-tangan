import { cn } from "@/lib/utils";
import { Button } from "./ui";

const STEPS = ["Pilih tujuan", "AI cari bukti", "Kamu putuskan"];

/** Panduan tiga langkah gaya papan rambu. `now`: langkah (mulai dari 0) yang sedang dikerjakan di layar ini. */
export default function Guide({ now, onClose }: { now: number[]; onClose: () => void }) {
  return (
    <section
      aria-label="Cara kerja"
      className="mb-5 flex flex-col items-start gap-x-6 gap-y-3 rounded-lg border-[1.5px] border-line bg-surface px-4 py-3 text-[14px] md:flex-row md:items-center"
    >
      <ol className="flex flex-1 flex-wrap items-center gap-x-6 gap-y-2">
        {STEPS.map((step, i) => {
          const active = now.includes(i);
          return (
            <li
              key={step}
              aria-current={active ? "step" : undefined}
              className={cn("inline-flex items-center gap-2 text-ink-2", active && "font-bold text-ink")}
            >
              <span
                aria-hidden="true"
                className={cn(
                  "grid h-5 w-5 flex-none place-items-center rounded-full font-display text-[12px] leading-none",
                  active ? "bg-accent text-on-accent" : "border border-control text-ink-3",
                )}
              >
                {i + 1}
              </span>
              {step}
            </li>
          );
        })}
      </ol>
      <Button id="tutup-panduan" variant="link" onClick={onClose} className="text-[13.5px]">
        Mengerti
      </Button>
    </section>
  );
}
