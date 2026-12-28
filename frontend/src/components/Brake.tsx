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
 * Logo utama REM TANGAN — ditracing presisi dari referensi sakelar fisik (toggle/fader)
 * dalam posisi tengah (hold state):
 * - Bingkai navy solid (#0f1f45): "diam".
 * - Bidang putih berundak (#f6f8fc): lintasan pengunci di sisi kiri-bawah.
 * - Bidang biru (#1d4ed8): lengan sakelar asimetris yang bergerak / menahan di sisi kanan-atas.
 * - Potongan kecil Amber (#f5a80c): detent (titik pengunci jeda).
 */
export function BrakeMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 64 64" fill="none" className={cn("block", className)} aria-hidden="true">
      <rect x="2" y="2" width="60" height="60" rx="16" fill="#0f1f45" />
      <rect x="2.75" y="2.75" width="58.5" height="58.5" rx="15.25" stroke="#ffffff" strokeOpacity="0.14" strokeWidth="1.5" />
      <path
        d="M11 11.5C11 10.12 12.12 9 13.5 9H18.2C19.58 9 20.7 10.12 20.7 11.5V19.6C20.7 20.98 21.82 22.1 23.2 22.1H24.6C25.35 22.1 26.06 22.43 26.54 23L36.8 35.1C37.26 35.64 37.5 36.32 37.5 37.02V40.3C37.5 41.68 38.62 42.8 40 42.8H50.5C51.88 42.8 53 43.92 53 45.3V50.5C53 51.88 51.88 53 50.5 53H28.5C27.12 53 26 51.88 26 50.5V48.2C26 46.82 24.88 45.7 23.5 45.7H18.2C16.82 45.7 15.7 44.58 15.7 43.2V34.6C15.7 33.22 14.58 32.1 13.2 32.1H13C11.9 32.1 11 31.2 11 30.1V11.5Z"
        fill="#f6f8fc"
      />
      <path
        d="M25.5 11.5C25.5 10.12 26.62 9 28 9H36.6C37.3 9 37.98 9.29 38.45 9.81L52.35 24.8C52.77 25.25 53 25.85 53 26.47V36.1C53 37.48 51.88 38.6 50.5 38.6H43.4C42.68 38.6 42 38.29 41.52 37.75L32.1 27.15C31.63 26.62 31.37 25.94 31.37 25.23V22.5C31.37 21.12 30.25 20 28.87 20H28C26.62 20 25.5 18.88 25.5 17.5V11.5Z"
        fill="#1d4ed8"
      />
      <rect x="29" y="12.2" width="5.8" height="3.2" rx="1.6" fill="#f5a80c" />
    </svg>
  );
}

/**
 * Tuas rem tangan awal (digunakan sebagai latar belakang beropasitas rendah).
 * - `pulled`: tuas tertarik ke sudut -34° selama transaksi ditahan.
 * - `timeLeft` (0 sampai 1): gerigi amber yang menyala mengikuti sisa jeda.
 */
export function Brake({ pulled, timeLeft = 0, className }: { pulled: boolean; timeLeft?: number; className?: string }) {
  return (
    <svg viewBox="0 0 340 208" className={cn("pointer-events-none select-none block w-full", className)} aria-hidden="true">
      <defs>
        <linearGradient id="brake-grip" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#6b7178" /><stop offset="0.35" stopColor="#3a4048" /><stop offset="1" stopColor="#1c2026" />
        </linearGradient>
        <linearGradient id="brake-steel" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#f4f3ee" /><stop offset="0.45" stopColor="#b4b6b8" /><stop offset="1" stopColor="#80848a" />
        </linearGradient>
        <linearGradient id="brake-boot" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#2c3238" /><stop offset="1" stopColor="#15181c" />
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
        return (
          <line
            key={i}
            x1={a.x}
            y1={a.y}
            x2={b.x}
            y2={b.y}
            strokeWidth={major ? 3 : 2}
            strokeLinecap="round"
            stroke={lit ? "#ffd200" : "#3d444c"}
            style={{ transition: "stroke 200ms" }}
          />
        );
      })}

      {/* Tuas */}
      <g className="lever" style={{ transform: `rotate(${pulled ? -MAX_ANGLE : 0}deg)` }}>
        <rect x="74" y="161" width="52" height="14" rx="3" fill="url(#brake-steel)" />
        <rect x="118" y="152" width="98" height="32" rx="14" fill="url(#brake-grip)" />
        <path d="M130 159.5H204" stroke="#a4a8ad" strokeWidth="1" strokeDasharray="4 3" opacity="0.65" />
        <rect x="112" y="155" width="9" height="26" rx="3" fill="url(#brake-steel)" />
        <rect x="213" y="160" width="12" height="16" rx="5" fill="#ffd200" />
        <rect x="213" y="161" width="10" height="3" rx="1.5" fill="#fff0a0" />
      </g>

      {/* Dudukan */}
      <path d="M26 200c4-30 18-52 44-54 28-2 44 20 50 54Z" fill="url(#brake-boot)" />
      <path d="M40 190c22-7 44-7 66 0M46 176c18-6 36-6 54 0M54 163c12-4 24-4 36 0" fill="none" stroke="#4a525b" strokeWidth="1.5" strokeLinecap="round" />
      <rect x="10" y="198" width="128" height="6" rx="3" fill="#323941" />
    </svg>
  );
}
