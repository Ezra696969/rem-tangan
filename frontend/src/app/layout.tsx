import type { Metadata } from "next";
import { Plus_Jakarta_Sans } from "next/font/google";
import "./globals.css";

const jakarta = Plus_Jakarta_Sans({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700", "800"],
  variable: "--font-jakarta",
  display: "swap",
});

export const metadata: Metadata = { title: "REM TANGAN — Rem Transaksi Berbasis Bukti", description: "Konsol demo banking & compliance: penahanan transfer berbasis bukti sintetis & agent." };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return <html lang="id" className={jakarta.variable}><body>{children}</body></html>;
}
