import type { Metadata } from "next";
import "./globals.css";
export const metadata: Metadata = { title: "REM TANGAN — Rem Transaksi Berbasis Bukti", description: "Konsol demo banking & compliance: penahanan transfer berbasis bukti sintetis & agent." };
export default function RootLayout({ children }: { children: React.ReactNode }) {
  return <html lang="id"><body>{children}</body></html>;
}
