import type { Metadata } from "next";
import { Anton, Archivo, Caveat, Geist, Geist_Mono, Inter, Playfair_Display } from "next/font/google";
import { APP_NAME } from "@/lib/app-name";
import { THEME_SCRIPT } from "@/components/shell/theme-script";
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

// The Artist OS fonts, for the artists' own pages. Not loaded ahead: a fan's page
// never uses them, so a fan never downloads them.
const dsSans = Inter({ variable: "--ds-sans", subsets: ["latin"], display: "swap", preload: false });
const dsDisplay = Archivo({ variable: "--ds-display", subsets: ["latin"], axes: ["wdth"], display: "swap", preload: false });

// Other title fonts the Hero block offers. Not loaded ahead: a fan's phone only
// downloads one if the page uses it.
const poster = Anton({ variable: "--font-poster", subsets: ["latin"], weight: "400", preload: false });
const hand = Caveat({ variable: "--font-hand", subsets: ["latin"], weight: "700", preload: false });

export const metadata: Metadata = {
  title: APP_NAME,
  description: "Build funnel pages from blocks, publish them and collect opted-in emails.",
  // Full address online: funnels are shown through the artist's site, which
  // doesn't have this file (public/icon.svg).
  icons: { icon: `${APP_URL}/icon.svg` },
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en-AU"
      suppressHydrationWarning // the script below may set data-theme first
      className={`${geistSans.variable} ${geistMono.variable} ${display.variable} ${poster.variable} ${hand.variable} ${dsSans.variable} ${dsDisplay.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col">
        <script dangerouslySetInnerHTML={{ __html: THEME_SCRIPT }} />
        {children}
      </body>
    </html>
  );
}
