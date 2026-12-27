import type { Metadata } from "next";
import { parseEmbed } from "@/lib/embeds";
import { APP_URL } from "@/lib/site";
import type { Block, Funnel } from "@/lib/types";

// What a link to a funnel shows when it's sent in WhatsApp, Messages,
// Instagram, Facebook and so on (Open Graph tags). Set under "When the link is
// shared" in the editor; anything left empty comes from the first page's Hero
// (title, artist, small line, photo), then the video's cover.

const str = (v: unknown) => (typeof v === "string" ? v.trim() : "");

function find(blocks: Block[], type: string): Block | null {
  for (const b of blocks) {
    if (b.type === type) return b;
    for (const list of b.children ?? []) {
      const hit = find(list, type);
      if (hit) return hit;
    }
  }
  return null;
}

function videoCover(blocks: Block[]): string {
  const v = find(blocks, "video");
  const m = /youtube-nocookie\.com\/embed\/([\w-]+)/.exec(parseEmbed(str(v?.props.url))?.src ?? "");
  return m ? `https://i.ytimg.com/vi/${m[1]}/hqdefault.jpg` : "";
}

// Apps need a full address for the picture. Photos on the builder (/media/...)
// go through Next's image resizer: WhatsApp skips pictures over a few hundred
// KB, and phone photos are often several MB (1200 px wide JPEG is ~150 KB).
function absolute(src: string): string {
  if (!src) return "";
  if (/^https?:\/\//.test(src)) return src;
  if (src.startsWith("/") && APP_URL) return `${APP_URL}/_next/image?url=${encodeURIComponent(src)}&w=1200&q=70`;
  return "";
}

// url: the funnel's one address to share, wherever this visitor found it.
export function shareMetadata(funnel: Funnel, url: string, pageName?: string): Metadata {
  const blocks = funnel.steps[0]?.blocks ?? [];
  const hero = find(blocks, "hero");
  const heroTitle = str(hero?.props.title);
  const artist = str(hero?.props.artist);
  const title =
    str(funnel.theme.shareTitle) || (heroTitle && artist ? `${heroTitle} · ${artist}` : heroTitle || artist || funnel.name);
  const description = str(funnel.theme.shareText) || str(hero?.props.eyebrow) || undefined;
  const image = absolute(str(funnel.theme.shareImage) || str(hero?.props.image) || videoCover(blocks));
  const full = /^https?:\/\//.test(url) ? url : undefined;
  return {
    title: pageName ? `${pageName} · ${title}` : title,
    description,
    alternates: full ? { canonical: full } : undefined,
    openGraph: { type: "website", title, description, url: full, images: image ? [{ url: image }] : undefined },
    twitter: { card: image ? "summary_large_image" : "summary", title, description, images: image ? [image] : undefined },
  };
}
