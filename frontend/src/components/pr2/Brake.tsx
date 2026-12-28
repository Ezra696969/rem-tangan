import { cn } from "@/lib/utils";

const MAX_ANGLE = 34;
const NOTCHES = 13;
const PIVOT = { x: 74, y: 168 };

function point(radius: number, angle: number) {
  const rad = (angle * Math.PI) / 180;
  // Dibulatkan supaya hasil server dan browser sama persis.
  return { x: +(PIVOT.x + radius * Math.cos(rad)).toFixed(2), y: +(PIVOT.y - radius * Math.sin(rad)).toFixed(2) };
}

/**
 * Tuas rem tangan. `pulled`: tuas tertarik selama uang ditahan.
 * `timeLeft` (0 sampai 1): gerigi yang menyala menunjukkan sisa jeda.
 */
export function Brake({ pulled, timeLeft = 0, className }: { pulled: boolean; timeLeft?: number; className?: string }) {
  return (
    <svg viewBox="0 0 340 208" className={cn("block w-full", className)} aria-hidden="true">
      <defs>
        <linearGradient id="brake-grip" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#5a6b94" /><stop offset="0.35" stopColor="#324166" /><stop offset="1" stopColor="#1b2642" />
        </linearGradient>
        <linearGradient id="brake-steel" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#f1f5ff" /><stop offset="0.45" stopColor="#a7b7db" /><stop offset="1" stopColor="#6b7da6" />
        </linearGradient>
        <linearGradient id="brake-boot" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#314169" /><stop offset="1" stopColor="#19233d" />
        </linearGradient>
      </defs>

      {/* Gerigi */}
      {Array.from({ length: NOTCHES }, (_, i) => {
        const at = i / (NOTCHES - 1);
        const angle = at * MAX_ANGLE;
        const major = i % 4 === 0;
        const a = point(major ? 236 : 241, angle);
        const b = point(250, angle);
        const lit = timeLeft > 0 && at <= timeLeft + 0.001;
        return <line key={i} x1={a.x} y1={a.y} x2={b.x} y2={b.y} strokeWidth={major ? 3 : 2} strokeLinecap="round" stroke={lit ? "#f5a80c" : "#3d5185"} style={{ transition: "stroke 200ms" }} />;
      })}

      {/* Tuas */}
      <g className="lever" style={{ transform: `rotate(${pulled ? -MAX_ANGLE : 0}deg)` }}>
        <rect x="74" y="161" width="52" height="14" rx="3" fill="url(#brake-steel)" />
        <rect x="118" y="152" width="98" height="32" rx="14" fill="url(#brake-grip)" />
        <path d="M130 159.5H204" stroke="#8da2cf" strokeWidth="1" strokeDasharray="4 3" opacity="0.65" />
        <rect x="112" y="155" width="9" height="26" rx="3" fill="url(#brake-steel)" />
        <rect x="213" y="160" width="12" height="16" rx="5" fill="#f5a80c" />
        <rect x="213" y="161" width="10" height="3" rx="1.5" fill="#ffd57a" />
      </g>

      {/* Dudukan */}
      <path d="M26 200c4-30 18-52 44-54 28-2 44 20 50 54Z" fill="url(#brake-boot)" />
      <path d="M40 190c22-7 44-7 66 0M46 176c18-6 36-6 54 0M54 163c12-4 24-4 36 0" fill="none" stroke="#475c91" strokeWidth="1.5" strokeLinecap="round" />
      <rect x="10" y="198" width="128" height="6" rx="3" fill="#3a4c7a" />
    </svg>
  );
}

/** Tanda produk: tuas yang sama, disederhanakan di atas biru fintech. */
export function BrakeMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" className={className} aria-hidden="true">
      <rect width="32" height="32" rx="9" fill="#0f1f45" />
      <path d="M9.5 23 22 11.5" stroke="#f4f7ff" strokeWidth="4" strokeLinecap="round" />
      <circle cx="23.4" cy="10.2" r="2.5" fill="#f5a80c" />
      <path d="M6.5 25.5h9" stroke="#f4f7ff" strokeWidth="2.5" strokeLinecap="round" />
    </svg>
  );
}
