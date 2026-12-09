// Small pieces several blocks share. Colours always come from the funnel theme
// (CSS variables set on the page root in RenderPage), never hard-coded.

"use client";

import type { ReactNode } from "react";
import type React from "react";
import { useRuntime } from "@/runtime/context";
import { parseEmbed } from "@/lib/embeds";
import type { Block } from "@/lib/types";

// The cover image of the first YouTube video on a page, so a Hero or Reward
// card looks finished before the artist adds their own photo.
export function videoThumbnail(blocks: Block[]): string {
  for (const b of blocks) {
    if (b.type === "video") {
      const m = /youtube-nocookie\.com\/embed\/([\w-]+)/.exec(parseEmbed(str(b.props.url))?.src ?? "");
      if (m) return `https://i.ytimg.com/vi/${m[1]}/maxresdefault.jpg`;
    }
    for (const list of b.children ?? []) {
      const t = videoThumbnail(list);
      if (t) return t;
    }
  }
  return "";
}

// Not every video has the full-size cover: drop to the smaller widescreen one.
// (The standard "hqdefault" cover has black bars baked in, so it's skipped.)
export function onCoverError(e: React.SyntheticEvent<HTMLImageElement>) {
  const img = e.currentTarget;
  if (img.src.includes("/maxresdefault.jpg")) img.src = img.src.replace("/maxresdefault.jpg", "/mqdefault.jpg");
}

// A full https link, or a file in this app's public/media folder ("/media/photo.jpg").
// Media uploads will replace the folder later.
const isUrl = (v: string) => /^https:\/\//.test(v) || /^\/media\/[\w.-]+$/.test(v);
export const imageOr = (v: unknown, fallback: string) => (isUrl(str(v)) ? str(v) : fallback);

// Shape only (no colour), so the locked button can use its own colours.
export const buttonShape =
  "inline-flex min-h-12 items-center justify-center gap-2 rounded-[var(--fb-radius)] px-6 py-3 text-base font-semibold transition disabled:cursor-not-allowed";

export const themedButton = `${buttonShape} bg-[var(--fb-accent)] text-[var(--fb-accent-text)] hover:brightness-110 active:brightness-95`;

export const themedInput =
  "w-full min-h-12 rounded-[var(--fb-radius)] border border-[color-mix(in_srgb,var(--fb-text)_25%,transparent)] bg-[var(--fb-bg)] px-4 py-3 text-base text-[var(--fb-text)] placeholder:text-[var(--fb-muted)] outline-none focus:border-[var(--fb-accent)]";

// Shown in the editor when a block has nothing to show yet (e.g. no song link).
// Visitors never see it: on a live page an unfinished block shows nothing.
export function Placeholder({ children }: { children: ReactNode }) {
  const rt = useRuntime();
  if (rt.mode === "live") return null;
  return (
    <div className="rounded-[var(--fb-radius)] border-2 border-dashed border-[color-mix(in_srgb,var(--fb-text)_25%,transparent)] px-4 py-6 text-center text-sm text-[var(--fb-muted)]">
      {children}
    </div>
  );
}

export const str = (v: unknown, fallback = "") => (typeof v === "string" ? v : fallback);
export const num = (v: unknown, fallback = 0) => (typeof v === "number" && Number.isFinite(v) ? v : fallback);
export const bool = (v: unknown) => v === true;
