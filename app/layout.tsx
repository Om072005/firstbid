import type { Metadata, Viewport } from "next";
import { Instrument_Serif, Inter, Inter_Tight, JetBrains_Mono } from "next/font/google";
import { Providers } from "@/components/providers";
import "./globals.css";

const inter = Inter({ variable: "--font-inter", subsets: ["latin", "latin-ext"] });
const interTight = Inter_Tight({ variable: "--font-inter-tight", subsets: ["latin", "latin-ext"] });
const instrument = Instrument_Serif({ variable: "--font-instrument", subsets: ["latin", "latin-ext"], weight: "400" });
const jetbrains = JetBrains_Mono({ variable: "--font-jetbrains", subsets: ["latin", "latin-ext"] });

export const metadata: Metadata = {
  title: { default: "TenderLens: can I bid on this tender?", template: "%s · TenderLens" },
  description: "Drop a government tender PDF. Find out in about a minute whether your small business can bid, with proof from the page.",
};

export const viewport: Viewport = {
  width: "device-width", initialScale: 1, viewportFit: "cover",
  themeColor: [{ media: "(prefers-color-scheme: light)", color: "#e4e4e0" }, { media: "(prefers-color-scheme: dark)", color: "#111111" }],
};

const applyTheme = `try{var t=localStorage.getItem("tenderlens:theme");if(t?t==="dark":matchMedia("(prefers-color-scheme: dark)").matches)document.documentElement.classList.add("dark")}catch(e){}`;

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en-IN" suppressHydrationWarning className={`${inter.variable} ${interTight.variable} ${instrument.variable} ${jetbrains.variable}`}>
      <head><script dangerouslySetInnerHTML={{ __html: applyTheme }} /></head>
      <body className="min-h-dvh"><Providers>{children}</Providers></body>
    </html>
  );
}
