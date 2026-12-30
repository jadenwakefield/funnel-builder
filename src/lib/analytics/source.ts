// Where a fan came from: the pure parts. In order:
//   1. The artist's own tagged link (?from=instagram, or the usual utm_source).
//   2. The app the page is open in (Instagram and friends hide the referrer).
//   3. The site that linked here. Only its name is kept, never the full address.
// Nothing known is "direct": typed in, a text message, an untagged QR code.

export type Source = { source: string; campaign: string };

// "Summer Tour!" → "summer tour". Matches the check in migration 0009.
export function tidy(v: unknown, max: number): string {
  if (typeof v !== "string") return "";
  return v
    .toLowerCase()
    .replace(/[^a-z0-9 ._-]+/g, " ")
    .replace(/\s+/g, " ")
    .replace(/^[^a-z0-9]+/, "")
    .slice(0, max)
    .trim();
}

const SITES: [RegExp, string][] = [
  [/(^|\.)instagram\.com$/, "instagram"],
  [/(^|\.)tiktok\.com$/, "tiktok"],
  [/(^|\.)(facebook\.com|fb\.com|fb\.me|messenger\.com)$/, "facebook"],
  [/(^|\.)(youtube\.com|youtu\.be)$/, "youtube"],
  [/(^|\.)(t\.co|x\.com|twitter\.com)$/, "x"],
  [/(^|\.)(threads\.net|threads\.com)$/, "threads"],
  [/(^|\.)spotify\.com$/, "spotify"],
  [/(^|\.)reddit\.com$/, "reddit"],
  [/(^|\.)linktr\.ee$/, "linktree"],
  [/(^|\.)google\.[a-z.]+$/, "google"],
  [/(^|\.)bing\.com$/, "bing"],
];
const APPS: [RegExp, string][] = [
  [/Instagram/i, "instagram"],
  [/TikTok|musical_ly|BytedanceWebview/i, "tiktok"],
  [/FBAN|FBAV|FB_IAB/i, "facebook"],
];
// The short names ads tools use.
const SAME: Record<string, string> = { ig: "instagram", fb: "facebook", yt: "youtube", tt: "tiktok", twitter: "x" };

const bare = (host: string) => host.toLowerCase().replace(/^www\./, "");

export function sourceOf(search: string, referrer: string, userAgent: string, ownHosts: string[]): Source {
  const q = new URLSearchParams(search);
  const campaign = tidy(q.get("utm_campaign") ?? q.get("campaign"), 60);
  const tag = tidy(q.get("from") ?? q.get("utm_source"), 40);
  if (tag) return { source: SAME[tag] ?? tag, campaign };
  const app = APPS.find(([re]) => re.test(userAgent));
  if (app) return { source: app[1], campaign };
  let host = "";
  try {
    host = bare(new URL(referrer).hostname);
  } catch {
    // no referrer
  }
  if (!host) return { source: "direct", campaign };
  if (ownHosts.some((h) => bare(h) === host)) return { source: "your website", campaign };
  const site = SITES.find(([re]) => re.test(host));
  return { source: site ? site[1] : tidy(host, 40) || "direct", campaign };
}

const NAMES: Record<string, string> = { tiktok: "TikTok", youtube: "YouTube", qr: "QR code", dm: "DM", friend: "Shared by a fan" };
export const sourceName = (s: string) => NAMES[s] ?? (s.includes(".") ? s : s.charAt(0).toUpperCase() + s.slice(1));
