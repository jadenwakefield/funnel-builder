// The look a new funnel starts with. Kept apart from the store so server
// code can use it without loading the block components.
import type { Theme } from "@/lib/types";

export const DEFAULT_THEME: Theme = {
  // Artist OS brand (sosa-portal docs/DESIGN.md, dark theme): near-black, warm off-white, gold.
  background: "#0b0b0c",
  surface: "#141415",
  text: "#f7f5f0",
  muted: "#a3a09a",
  accent: "#e2b84b",
  accentText: "#0b0b0c",
  radius: "m",
  headingFont: "sans",
  bodyFont: "sans",
};
