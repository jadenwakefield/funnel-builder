// Small pieces several blocks share. Colours always come from the funnel theme
// (CSS variables set on the page root in RenderPage), never hard-coded.

"use client";

import { Play } from "lucide-react";
import type { ReactNode } from "react";
import type React from "react";
import { useRuntime } from "@/runtime/context";
import { parseEmbed, youtubeCover } from "@/lib/embeds";
import { appUrl } from "@/lib/site";
import type { Block, Props } from "@/lib/types";

// The cover image of the first YouTube video on a page, so a Hero or Reward
// card looks finished before the artist adds their own photo.
export function videoThumbnail(blocks: Block[]): string {
  for (const b of blocks) {
    if (b.type === "video") {
      const cover = youtubeCover(parseEmbed(str(b.props.url))?.src ?? "");
      if (cover) return cover;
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

// A full web link (which includes photos the artist uploaded), or a file in
// public/media ("/media/photo.jpg").
const isUrl = (v: string) => /^https?:\/\//.test(v) || /^\/media\/[\w.-]+$/.test(v);
// public/media photos come from the builder, so they also load through the artist's site.
export const imageOr = (v: unknown, fallback: string) => (isUrl(str(v)) ? (str(v).startsWith("/media/") ? appUrl(str(v)) : str(v)) : fallback);

// Shape only (no colour), so the locked button can use its own colours.
export const buttonShape =
  "inline-flex min-h-12 items-center justify-center gap-2 rounded-[var(--fb-radius)] px-6 py-3 text-base font-semibold transition disabled:cursor-not-allowed";

export const themedButton = `${buttonShape} bg-[var(--fb-accent)] text-[var(--fb-accent-text)] hover:brightness-110 active:brightness-95`;

// The premium gold button: gradient, glow, a light that sweeps across (add
// <span className={shineClass} /> inside), and an arrow that nudges on hover.
export const premiumButton =
  "group relative inline-flex min-h-14 w-full items-center justify-center gap-2 overflow-hidden rounded-full bg-[linear-gradient(180deg,color-mix(in_srgb,var(--fb-accent)_80%,white),var(--fb-accent)_55%,color-mix(in_srgb,var(--fb-accent)_85%,black))] px-6 text-[17px] font-semibold text-[var(--fb-accent-text)] shadow-[0_10px_30px_-8px_color-mix(in_srgb,var(--fb-accent)_80%,transparent),inset_0_1px_0_rgb(255_255_255/0.4)] transition hover:brightness-105 active:scale-[0.98] disabled:opacity-70";
export const shineClass =
  "fb-shine pointer-events-none absolute inset-y-0 left-0 w-1/3 bg-[linear-gradient(90deg,transparent,rgb(255_255_255/0.5),transparent)]";

export const themedInput =
  "w-full min-h-12 rounded-[var(--fb-radius)] border border-[color-mix(in_srgb,var(--fb-text)_25%,transparent)] bg-[var(--fb-bg)] px-4 py-3 text-base text-[var(--fb-text)] placeholder:text-[var(--fb-muted)] outline-none focus:border-[var(--fb-accent)]";

// Shown in the editor when a block has nothing to show yet (e.g. no song link).
// Visitors never see it: on a live page an unfinished block shows nothing.
export function Placeholder({ children, player, rows }: { children: ReactNode; player?: boolean; rows?: boolean }) {
  const rt = useRuntime();
  if (rt.mode === "live") return null;
  if (rt.still && rows)
    return (
      <div className="space-y-3">
        {[0, 1, 2].map((i) => (
          <div key={i} className="flex h-14 items-center gap-3 rounded-[var(--fb-radius)] bg-[var(--fb-surface)] px-4">
            <span className="size-7 rounded-full bg-[var(--fb-accent)] opacity-80" />
            <span className="h-2.5 rounded-full bg-[color-mix(in_srgb,var(--fb-text)_30%,transparent)]" style={{ width: `${46 - i * 9}%` }} />
          </div>
        ))}
      </div>
    );
  if (rt.still)
    return (
      <div className="grid aspect-video place-items-center rounded-[var(--fb-radius)] bg-[radial-gradient(90%_120%_at_70%_0%,color-mix(in_srgb,var(--fb-accent)_38%,var(--fb-surface)),var(--fb-surface)_70%)]">
        {player && (
          <span className="grid size-16 place-items-center rounded-full bg-[var(--fb-accent)] text-[var(--fb-accent-text)]">
            <Play className="size-6 translate-x-0.5 fill-current" aria-hidden />
          </span>
        )}
      </div>
    );
  return (
    <div className="rounded-[var(--fb-radius)] border-2 border-dashed border-[color-mix(in_srgb,var(--fb-text)_25%,transparent)] px-4 py-6 text-center text-sm text-[var(--fb-muted)]">
      {children}
    </div>
  );
}

export const str = (v: unknown, fallback = "") => (typeof v === "string" ? v : fallback);
export const num = (v: unknown, fallback = 0) => (typeof v === "number" && Number.isFinite(v) ? v : fallback);
export const bool = (v: unknown) => v === true;
// The rows of a "list" field (links, shows, quotes...). Anything odd is dropped.
export const items = (v: unknown): Props[] => (Array.isArray(v) ? v.filter((x): x is Props => !!x && typeof x === "object" && !Array.isArray(x)) : []);
