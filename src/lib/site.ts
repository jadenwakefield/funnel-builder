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

// The artist's site sends every address it doesn't have itself to the builder
// (one catch-all rule in its netlify.toml), so a funnel can use any address
// except the site's own pages. Keep this in step with the site:
// jadenwakefield-site/public (pages, folders) and its netlify.toml redirects.
export const RESERVED_ADDRESSES = [
  "home", "index", "404", "assets",
  "terms", "terms-of-service", "privacy", "privacy-policy", "refunds", "refund-policy",
  "list", "unlock",
];

// Why a funnel address can't be used, or null if it's fine.
export function addressProblem(slug: string): string | null {
  if (slug.length < 2 || slug.length > 60) return "Use 2 to 60 characters.";
  if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(slug)) return "Use only a to z, 0 to 9 and single dashes.";
  if (RESERVED_ADDRESSES.includes(slug)) return `"${slug}" is a page on your website already. Pick another.`;
  return null;
}

// Puts "m=<the email's id>" on links to funnel pages in an email, so the page
// knows which fan came back (migration 0018). The page takes it off the address
// again straight away. `base` is the builder's address, for this computer.
export function markPageLinks(text: string, base: string, mark: string, site = SITE_URL): string {
  const at = (site || `${base}/f`).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return text.replace(new RegExp(`(${at}/([a-z0-9-]+)(?:/[a-z0-9-]+)?)(?![\\w/-]|\\.\\w)(\\?(?:[\\w=&%.+-]*[\\w=&%+-])?)?`, "gi"), (all, page: string, slug: string, query = "") => {
    if (site && RESERVED_ADDRESSES.includes(slug.toLowerCase())) return all;
    const rest = query.slice(1).split("&").filter((q: string) => q && !q.startsWith("m="));
    return `${page}?${[...rest, mark].join("&")}`;
  });
}

// The funnel page a link goes to, or null if it isn't one of ours.
export function pageIn(url: string, base: string, site = SITE_URL): { slug: string; step: string | null } | null {
  const at = site || `${base}/f`;
  const m = url.toLowerCase().startsWith(`${at.toLowerCase()}/`) && /^([a-z0-9-]+)(?:\/([a-z0-9-]+))?\/?(?:[?#].*)?$/i.exec(url.slice(at.length + 1).trim());
  if (!m || (site && RESERVED_ADDRESSES.includes(m[1].toLowerCase()))) return null;
  return { slug: m[1].toLowerCase(), step: m[2]?.toLowerCase() ?? null };
}

// The builder's own address for a path, so it still works through the artist's site.
export function appUrl(path: string): string {
  return SITE_URL ? `${APP_URL}${path}` : path;
}
