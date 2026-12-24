// The funnel's look as CSS variables. Set on the page root and on anything
// drawn outside it (src/runtime/Overlay.tsx).

import type { CSSProperties } from "react";
import type { Theme } from "@/lib/types";

const FONTS = {
  sans: 'var(--font-geist-sans), ui-sans-serif, system-ui, -apple-system, "Segoe UI", Roboto, sans-serif',
  serif: 'Georgia, "Times New Roman", serif',
  mono: "ui-monospace, Menlo, Consolas, monospace",
};
const RADIUS = { none: "0px", s: "6px", m: "12px", l: "22px" };

export function themeVars(t: Theme): CSSProperties {
  return {
    "--fb-bg": t.background,
    "--fb-surface": t.surface,
    "--fb-text": t.text,
    "--fb-muted": t.muted,
    "--fb-accent": t.accent,
    "--fb-accent-text": t.accentText,
    "--fb-radius": RADIUS[t.radius],
    "--fb-heading-font": FONTS[t.headingFont],
    "--fb-body-font": FONTS[t.bodyFont],
  } as CSSProperties;
}
