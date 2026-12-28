"use client";
import { cn } from "@/lib/utils";

/**
 * Sakelar mode terang / gelap sesuai referensi langit siang & malam:
 * - Light mode: langit biru berawan + matahari kuning di kiri.
 * - Dark mode: langit malam berbintang + bulan berkawah di kanan.
 */
export default function ThemeToggle({
  theme,
  onToggle,
  className,
}: {
  theme: "light" | "dark";
  onToggle: () => void;
  className?: string;
}) {
  const isDark = theme === "dark";
  return (
    <button
      type="button"
      role="switch"
      aria-checked={isDark}
      onClick={onToggle}
      aria-label={isDark ? "Ganti ke mode terang" : "Ganti ke mode gelap"}
      title={isDark ? "Mode terang" : "Mode gelap"}
      className={cn(
        "relative inline-flex h-[34px] w-[72px] flex-none items-center overflow-hidden rounded-full border p-1 transition-colors duration-300 ease-out focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-info",
        isDark
          ? "border-[#2a384c] bg-[#0a1424]"
          : "border-[#5d9ee6] bg-[#3b91f2]",
        className,
      )}
    >
      {/* Latar langit siang: cincin cahaya & awan berlapis */}
      <svg
        viewBox="0 0 72 34"
        className={cn(
          "pointer-events-none absolute inset-0 h-full w-full transition-opacity duration-300",
          isDark ? "opacity-0" : "opacity-100",
        )}
        aria-hidden="true"
      >
        <circle cx="17" cy="17" r="18" fill="#67aef8" fillOpacity="0.55" />
        <circle cx="17" cy="17" r="27" fill="#5da6f6" fillOpacity="0.35" />
        <circle cx="17" cy="17" r="36" fill="#509df5" fillOpacity="0.22" />
        {/* Awan belakang lembut */}
        <path
          d="M16 34 C19 25, 28 24, 34 27 C39 19, 50 18, 56 23 C62 12, 74 12, 76 22 L76 34 Z"
          fill="#d7e9fc"
        />
        {/* Awan depan putih */}
        <path
          d="M22 34 C25 27, 34 27, 39 30 C44 23, 55 22, 60 27 C64 17, 73 16, 76 24 L76 34 Z"
          fill="#f8fbff"
        />
      </svg>

      {/* Latar langit malam: pita cahaya & bintang belah ketupat */}
      <svg
        viewBox="0 0 72 34"
        className={cn(
          "pointer-events-none absolute inset-0 h-full w-full transition-opacity duration-300",
          isDark ? "opacity-100" : "opacity-0",
        )}
        aria-hidden="true"
      >
        <circle cx="55" cy="17" r="18" fill="#5b6675" fillOpacity="0.55" />
        <circle cx="55" cy="17" r="27" fill="#465261" fillOpacity="0.45" />
        <circle cx="55" cy="17" r="36" fill="#313d4d" fillOpacity="0.38" />
        {/* Bintang 4 sudut */}
        <path d="M13 6 L14.2 8.8 L17 10 L14.2 11.2 L13 14 L11.8 11.2 L9 10 L11.8 8.8 Z" fill="#f1f5f9" />
        <path d="M27 8.5 L27.8 10.2 L29.5 11 L27.8 11.8 L27 13.5 L26.2 11.8 L24.5 11 L26.2 10.2 Z" fill="#e2e8f0" />
        <path d="M19 19 L20 21.3 L22.3 22.3 L20 23.3 L19 25.6 L18 23.3 L15.7 22.3 L18 21.3 Z" fill="#cbd5e1" />
        <path d="M35 20 L36 22.2 L38.2 23.2 L36 24.2 L35 26.4 L34 24.2 L31.8 23.2 L34 22.2 Z" fill="#e2e8f0" />
        <path d="M11 26 L11.7 27.5 L13.2 28.2 L11.7 28.9 L11 30.4 L10.3 28.9 L8.8 28.2 L10.3 27.5 Z" fill="#94a3b8" />
        <path d="M41 8 L41.6 9.3 L42.9 9.9 L41.6 10.5 L41 11.8 L40.4 10.5 L39.1 9.9 L40.4 9.3 Z" fill="#cbd5e1" />
      </svg>

      {/* Kenop matahari (kiri) / bulan berkawah (kanan) */}
      <span
        aria-hidden="true"
        className={cn(
          "relative z-10 grid h-[26px] w-[26px] place-items-center rounded-full shadow-[0_2px_6px_rgba(15,23,42,0.28)] transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)]",
          isDark ? "translate-x-[38px] bg-[#949ba3]" : "translate-x-0 bg-[#ffe000]",
        )}
      >
        {/* Bayangan dalam tipis matahari */}
        {!isDark && (
          <span className="h-full w-full rounded-full shadow-[inset_-2px_-2px_0_rgba(217,158,0,0.45),inset_2px_2px_0_rgba(255,248,176,0.65)]" />
        )}
        {/* Kawah bulan */}
        {isDark && (
          <svg viewBox="0 0 26 26" className="h-full w-full" aria-hidden="true">
            <circle cx="13" cy="13" r="13" fill="#9aa0a6" />
            <circle cx="13" cy="13" r="12" fill="none" stroke="#c8cdd2" strokeOpacity="0.45" strokeWidth="1" />
            <circle cx="15.2" cy="9.2" r="2.8" fill="#525860" />
            <circle cx="9.6" cy="13.8" r="1.4" fill="#525860" />
            <circle cx="18.2" cy="15.2" r="1.7" fill="#525860" />
            <circle cx="12.8" cy="19" r="1.1" fill="#525860" />
          </svg>
        )}
      </span>
    </button>
  );
}
