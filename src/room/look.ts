import type { CSSProperties } from "react";
import { DEFAULT_THEME } from "@/editor/theme";
import type { Theme } from "@/lib/types";
import { themeVars } from "@/runtime/theme";

// The room's colours. Fans see the artist's own look, from their newest page; the
// artist sees it in Artist OS's, where gold stays for the next thing to do.

export const APP_LOOK = {
  "--r-bg": "var(--background)",
  "--r-card": "var(--card)",
  "--r-deep": "var(--background)",
  "--r-line": "var(--border)",
  "--r-text": "var(--foreground)",
  "--r-muted": "var(--muted-foreground)",
  "--r-accent": "var(--foreground)",
  "--r-on-accent": "var(--background)",
  "--r-light": "var(--chart-1)",
  "--r-dot": "color-mix(in oklab, var(--foreground) 20%, transparent)",
  "--r-glow": "color-mix(in oklab, var(--foreground) 10%, transparent)",
  "--r-round": "1rem",
  "--r-title": "var(--font-title)",
} as CSSProperties;

export function fanLook(theme: Partial<Theme> | null): CSSProperties {
  const t = { ...DEFAULT_THEME, ...theme };
  return {
    ...themeVars(t),
    "--r-bg": t.background,
    "--r-card": t.surface,
    "--r-deep": `color-mix(in oklab, ${t.background} 82%, ${t.surface})`,
    "--r-line": `color-mix(in oklab, ${t.text} 13%, transparent)`,
    "--r-text": t.text,
    "--r-muted": t.muted,
    "--r-accent": t.accent,
    "--r-on-accent": t.accentText,
    "--r-light": t.accent,
    "--r-dot": `color-mix(in oklab, ${t.text} 20%, transparent)`,
    "--r-glow": `color-mix(in oklab, ${t.accent} 23%, transparent)`,
    "--r-round": "1.25rem",
    "--r-title": "var(--fb-heading-font)",
    fontFamily: "var(--fb-body-font)",
  } as CSSProperties;
}
