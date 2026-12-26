// The shape of a funnel. This JSON is what the editor saves as a step's draft
// and what public pages render. Keep it plain data (no functions, no classes).

export type BlockType =
  | "heading"
  | "text"
  | "image"
  | "video"
  | "music"
  | "button"
  | "form"
  | "countdown"
  | "offer"
  | "spacer"
  | "columns"
  | "section"
  | "hero"
  | "reward"
  | "inbox"
  | "links"
  | "shows"
  | "quotes"
  | "faq"
  | "bar"
  | "survey"
  | "party"
  | "pass";

export type Spacing = "none" | "s" | "m" | "l";

export type BlockStyle = {
  align: "left" | "center";
  spaceAbove: Spacing;
  spaceBelow: Spacing;
  width: "narrow" | "normal" | "full";
  textColour: "text" | "muted" | "accent";
  hideOnPhone: boolean;
  hideOnDesktop: boolean;
};

// Locks and unlocks (SPEC section 4).
export type Trigger =
  | { kind: "listened"; blockId: string; seconds: number }
  | { kind: "time_on_page"; seconds: number }
  | { kind: "joined" }
  | { kind: "countdown_ended"; blockId: string }
  | { kind: "clicked"; blockId: string };

export type Unlock = {
  when: Trigger[]; // all must be true
  whileLocked: "show_locked" | "hide";
  lockedLabel: string;
};

export type Props = Record<string, unknown>;

export type Block = {
  id: string;
  type: BlockType;
  props: Props;
  style: BlockStyle;
  unlock?: Unlock;
  // Columns: one list per column. Section: a single list.
  children?: Block[][];
  // A/B test: what half the fans see in place of props (src/lib/abtest.ts).
  test?: { id: string; props: Props };
};

export type Step = {
  id: string;
  name: string;
  slug: string;
  type: "page"; // later: "checkout" | "upsell"
  blocks: Block[];
};

export type Theme = {
  background: string;
  surface: string;
  text: string;
  muted: string;
  accent: string;
  accentText: string;
  radius: "none" | "s" | "m" | "l";
  headingFont: "sans" | "serif" | "mono";
  bodyFont: "sans" | "serif" | "mono";
  // What the link shows when it's sent in messages and posts (src/lib/share.ts).
  // Kept with the look so it's saved and published with it. Empty: from the Hero.
  shareTitle?: string;
  shareText?: string;
  shareImage?: string;
  // The artist's Meta Pixel, for their ads. Digits only (pixelIdFrom in lib/checks.ts).
  pixelId?: string;
};

export type Funnel = {
  id: string;
  name: string;
  slug: string;
  theme: Theme;
  steps: Step[];
};
