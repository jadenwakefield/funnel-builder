// The look a new funnel starts with. Kept apart from the store so server
// code can use it without loading the block components.
import type { Theme } from "@/lib/types";

export const DEFAULT_THEME: Theme = {
  background: "#0f0f12",
  surface: "#1c1c22",
  text: "#f4f4f5",
  muted: "#a1a1aa",
  accent: "#f5c542",
  accentText: "#111111",
  radius: "m",
  headingFont: "sans",
  bodyFont: "sans",
};
