import type { Metadata } from "next";
import { Anton, Caveat, Geist, Geist_Mono, Playfair_Display } from "next/font/google";
import { APP_URL } from "@/lib/site";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

// The big italic title in the Hero block.
const display = Playfair_Display({
  variable: "--font-display",
  subsets: ["latin"],
  style: ["italic", "normal"],
  weight: ["500"],
});

// Other title fonts the Hero block offers. Not loaded ahead: a fan's phone only
// downloads one if the page uses it.
const poster = Anton({ variable: "--font-poster", subsets: ["latin"], weight: "400", preload: false });
const hand = Caveat({ variable: "--font-hand", subsets: ["latin"], weight: "700", preload: false });

export const metadata: Metadata = {
  title: "Funnel Builder",
  description: "Build funnel pages from blocks, publish them and collect opted-in emails.",
  // Full address online: funnels are shown through the artist's site, which
  // doesn't have this file (public/icon.svg).
  icons: { icon: `${APP_URL}/icon.svg` },
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en-AU"
      className={`${geistSans.variable} ${geistMono.variable} ${display.variable} ${poster.variable} ${hand.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col">{children}</body>
    </html>
  );
}
