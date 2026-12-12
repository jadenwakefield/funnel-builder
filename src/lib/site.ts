// Where things live once the builder is online.
//
//   NEXT_PUBLIC_APP_URL   the builder itself, e.g. https://fans.jadenwakefield.com
//   NEXT_PUBLIC_SITE_URL  the artist's own site that shows the funnels,
//                         e.g. https://jadenwakefield.com
//
// The artist's site (Netlify for Jaden) passes /music-video through to the
// builder's /f/music-video. So with SITE_URL set:
//   * fans see jadenwakefield.com/{funnel}/{page}, and links between pages use that;
//   * the page's files (/_next, /media) and sign-ups (/api/join) come from
//     APP_URL, because the artist's site doesn't have them.
// With neither set (this computer), everything stays at /f/{funnel} as before.

const trim = (v: string | undefined) => (v ?? "").replace(/\/+$/, "");

export const APP_URL = trim(process.env.NEXT_PUBLIC_APP_URL);
export const SITE_URL = trim(process.env.NEXT_PUBLIC_SITE_URL);

// The path of a funnel page as fans see it.
export function funnelPath(slug: string, stepSlug?: string): string {
  const base = SITE_URL ? `/${slug}` : `/f/${slug}`;
  return stepSlug ? `${base}/${stepSlug}` : base;
}

// The full address to share ("Live at …").
export function funnelUrl(slug: string): string {
  return SITE_URL ? `${SITE_URL}/${slug}` : `/f/${slug}`;
}

// The builder's own address for a path, so it still works through the artist's site.
export function appUrl(path: string): string {
  return SITE_URL ? `${APP_URL}${path}` : path;
}
