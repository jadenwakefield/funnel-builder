// Colour maths for the Look panel: pick one brand colour and a background,
// and the rest of the theme is worked out so text and buttons stay readable.

import type { Theme } from "@/lib/types";

type RGB = [number, number, number];

function parse(hex: string): RGB {
  const h = hex.replace("#", "");
  const full = h.length === 3 ? h.split("").map((c) => c + c).join("") : h.padEnd(6, "0").slice(0, 6);
  return [0, 2, 4].map((i) => parseInt(full.slice(i, i + 2), 16) || 0) as RGB;
}

function hex([r, g, b]: RGB): string {
  return "#" + [r, g, b].map((v) => Math.round(Math.min(255, Math.max(0, v))).toString(16).padStart(2, "0")).join("");
}

// a mixed towards b by t (0 = all a, 1 = all b).
export function mix(a: string, b: string, t: number): string {
  const x = parse(a);
  const y = parse(b);
  return hex([0, 1, 2].map((i) => x[i] + (y[i] - x[i]) * t) as RGB);
}

// WCAG relative luminance and contrast ratio.
function luminance(c: string): number {
  const [r, g, b] = parse(c).map((v) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

export const isDark = (c: string) => luminance(c) < 0.18;

const INK = "#0b0b0c";
const PAPER = "#f7f5f0";

// Black or white text, whichever reads better on this colour.
export const textOn = (c: string) => (contrast(c, INK) >= contrast(c, PAPER) ? INK : PAPER);

// The whole palette from a background and a brand colour.
export function themeFrom(background: string, accent: string): Pick<Theme, "background" | "surface" | "text" | "muted" | "accent" | "accentText"> {
  const dark = isDark(background);
  const text = dark ? PAPER : "#141414";
  return {
    background,
    surface: dark ? mix(background, "#ffffff", 0.05) : mix(background, "#000000", 0.04),
    text,
    muted: mix(text, background, dark ? 0.38 : 0.4),
    accent,
    accentText: textOn(accent),
  };
}

// Ready-made starting points. Each is just a background and a brand colour.
export const LOOKS: { name: string; background: string; accent: string }[] = [
  { name: "Gold", background: "#0b0b0c", accent: "#e2b84b" },
  { name: "Neon", background: "#0a0b0a", accent: "#b9f53b" },
  { name: "Rose", background: "#120b0e", accent: "#ff5d8f" },
  { name: "Ocean", background: "#071018", accent: "#3ec7ff" },
  { name: "Ember", background: "#100b08", accent: "#ff6a2b" },
  { name: "Violet", background: "#0d0a14", accent: "#a98bff" },
  { name: "Paper", background: "#f6f2ea", accent: "#141414" },
  { name: "Blush", background: "#fbeef0", accent: "#c2185b" },
];

// Problems a fan would notice, each with a one-tap fix.
export function contrastWarnings(t: Theme): { message: string; fix: Partial<Theme> }[] {
  const out: { message: string; fix: Partial<Theme> }[] = [];
  if (contrast(t.accentText, t.accent) < 4.5)
    out.push({ message: "Button text is hard to read on your brand colour.", fix: { accentText: textOn(t.accent) } });
  if (contrast(t.text, t.background) < 4.5)
    out.push({ message: "Text is hard to read on the background.", fix: { text: isDark(t.background) ? PAPER : "#141414" } });
  if (contrast(t.accent, t.background) < 2) {
    const accent = isDark(t.background) ? mix(t.accent, "#ffffff", 0.45) : mix(t.accent, "#000000", 0.45);
    out.push({
      message: "Your brand colour is too close to the background, so buttons won't stand out.",
      fix: { accent, accentText: textOn(accent) },
    });
  }
  return out;
}
