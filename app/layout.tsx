import type { Metadata, Viewport } from "next";
import localFont from "next/font/local";
import { Providers } from "@/components/providers";
import { VeeDock } from "@/components/vee/vee-dock";
import "./globals.css";

// Self-hosted variable fonts (OFL, licences in public/fonts). Width axes drive the display motion.
const anybody = localFont({ src: "../public/fonts/anybody-var.woff2", variable: "--font-anybody", weight: "100 900", display: "swap" });
const martian = localFont({ src: "../public/fonts/martian-mono-var.woff2", variable: "--font-martian", weight: "100 800", display: "swap" });
const geist = localFont({ src: "../public/fonts/geist-var.woff2", variable: "--font-geist", weight: "100 900", display: "swap" });

export const metadata: Metadata = {
  title: { default: "Velora | Trade what happens next", template: "Velora | %s" },
  description:
    "Every prediction market on one live board, real Jupiter perps, and floors that protect your positions. On Solana mainnet.",
};

export const viewport: Viewport = { themeColor: "#09120d", colorScheme: "dark" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${anybody.variable} ${martian.variable} ${geist.variable}`}>
      <body>
        <a className="skip" href="#main">Skip to content</a>
        <Providers appId={process.env.NEXT_PUBLIC_PRIVY_APP_ID || null}>
          {children}
          <VeeDock />
        </Providers>
      </body>
    </html>
  );
}
