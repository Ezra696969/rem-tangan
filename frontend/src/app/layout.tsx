import type { Metadata, Viewport } from "next";
import { Geist_Mono, Plus_Jakarta_Sans } from "next/font/google";
import "./globals.css";

const jakarta = Plus_Jakarta_Sans({ subsets: ["latin"], weight: ["400", "500", "600"], variable: "--font-jakarta", display: "swap" });
const geistMono = Geist_Mono({ subsets: ["latin"], weight: ["400", "500"], variable: "--font-geist-mono", display: "swap" });

export const metadata: Metadata = {
  title: "REM TANGAN",
  description: "Jeda sukarela sebelum uang terkirim ke tujuan yang diduga menampung deposit judi online. Demo dengan data fiktif.",
};
export const viewport: Viewport = { width: "device-width", initialScale: 1, viewportFit: "cover", themeColor: "#f6f6f4" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return <html lang="id" className={`${jakarta.variable} ${geistMono.variable}`}><body>{children}</body></html>;
}
