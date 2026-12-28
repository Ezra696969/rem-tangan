import type { Metadata, Viewport } from "next";
import { Barlow, Barlow_Condensed, Geist_Mono, Plus_Jakarta_Sans } from "next/font/google";
import "./globals.css";

const jakarta = Plus_Jakarta_Sans({ subsets: ["latin"], weight: ["400", "500", "600", "700"], variable: "--font-jakarta", display: "swap" });
const barlow = Barlow({ subsets: ["latin"], weight: ["400", "500", "600", "700"], variable: "--font-barlow", display: "swap" });
const barlowCondensed = Barlow_Condensed({ subsets: ["latin"], weight: ["600", "700"], variable: "--font-barlow-condensed", display: "swap" });
const geistMono = Geist_Mono({ subsets: ["latin"], weight: ["400", "500"], variable: "--font-geist-mono", display: "swap" });

export const metadata: Metadata = {
  title: "REM TANGAN — Perbandingan Versi",
  description: "Bandingkan langsung VERSI PR#2 dan VERSI REVISI (revisi-ui-v2 + PR#2) dengan backend & login yang sama. Demo edukasi dengan data fiktif.",
};
export const viewport: Viewport = { width: "device-width", initialScale: 1, viewportFit: "cover", themeColor: "#0d1117" };

// Skrip kecil anti-flash untuk mengingat pilihan Light / Dark dan versi tampilan sebelum halaman digambar.
const BOOT = `(function(){try{var t=localStorage.getItem('rt-theme');if(t==='dark'){document.documentElement.dataset.theme='dark';}var p=new URLSearchParams(location.search).get('v');var v=(p==='pr2'||p==='revisi')?p:(localStorage.getItem('rt-ui-version')==='pr2'?'pr2':'revisi');document.documentElement.dataset.ui=v;}catch(e){}})();`;

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html
      lang="id"
      data-ui="revisi"
      suppressHydrationWarning
      className={`${jakarta.variable} ${barlow.variable} ${barlowCondensed.variable} ${geistMono.variable}`}
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: BOOT }} />
      </head>
      <body>{children}</body>
    </html>
  );
}
