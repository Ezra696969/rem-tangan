"use client";

export type UiVersion = "pr2" | "revisi";

/** Bilah pemilih versi di paling atas halaman supaya tim bisa membandingkan langsung dalam 1 URL. */
export default function VersionBar({
  version,
  onChange,
}: {
  version: UiVersion;
  onChange: (v: UiVersion) => void;
}) {
  return (
    <div
      role="region"
      aria-label="Pemilih versi tampilan"
      style={{
        height: "var(--bar-h)",
        background: "#0d1117",
        borderBottom: "1px solid #262c36",
        color: "#f4f5f7",
        fontFamily: 'ui-sans-serif, system-ui, -apple-system, "Segoe UI", sans-serif',
      }}
      className="sticky top-0 z-50 flex w-full items-center justify-between gap-3 px-3 sm:px-5"
    >
      <div className="flex min-w-0 items-center gap-2.5">
        <span className="hidden text-[11px] font-bold uppercase tracking-[0.08em] text-[#9aa3b2] sm:inline">
          REM TANGAN · Bandingkan
        </span>
        <div
          role="group"
          aria-label="Pilih versi"
          style={{ background: "#1b212b", border: "1px solid #303744" }}
          className="inline-flex items-center gap-0.5 rounded-lg p-0.5"
        >
          <button
            type="button"
            aria-pressed={version === "pr2"}
            onClick={() => onChange("pr2")}
            style={
              version === "pr2"
                ? { background: "#2563eb", color: "#ffffff" }
                : { background: "transparent", color: "#c3cad6" }
            }
            className="whitespace-nowrap rounded-md px-3 py-1 text-[11.5px] font-bold tracking-[0.03em] transition-colors hover:text-white"
          >
            VERSI PR#2
          </button>
          <button
            type="button"
            aria-pressed={version === "revisi"}
            onClick={() => onChange("revisi")}
            style={
              version === "revisi"
                ? { background: "#f5f4ee", color: "#14181d" }
                : { background: "transparent", color: "#c3cad6" }
            }
            className="whitespace-nowrap rounded-md px-3 py-1 text-[11.5px] font-bold tracking-[0.03em] transition-colors hover:text-white"
          >
            VERSI REVISI
          </button>
        </div>
      </div>

      <span className="hidden truncate text-[11.5px] text-[#9aa3b2] md:inline">
        {version === "pr2"
          ? "Tampilan PR #2 (putih-biru sederhana)"
          : "Tampilan revisi-ui-v2 + PR #2 (papan rambu stasiun)"}
        {" · "}
        Sesi login tetap tersambung
      </span>
    </div>
  );
}
