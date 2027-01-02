// Where things live once the builder is online (docs/ADDRESSES.md).
//
//   NEXT_PUBLIC_APP_URL    the builder itself, e.g. https://fans.jadenwakefield.com
//   NEXT_PUBLIC_LINKS_URL  the address artists' links share, e.g. https://example.page.
//                          Every artist has a link name on it: example.page/mia/midnight
//   NEXT_PUBLIC_SITE_URL   the first artist's own site, which shows their funnels:
//                          https://jadenwakefield.com
//
// An artist's funnels open at one of these, first match wins (pageRoot):
//   1. a web address of their own, connected in Settings: fans.mia.com/midnight
//   2. the first artist's site (only funnels made before link names: "on_site")
//   3. their link name on the shared address: example.page/mia/midnight
//
// The first artist's site (Netlify) passes /music-video through to the builder's
// /f/music-video. It doesn't have the page's files or sign-ups, so those come
// from APP_URL. The other two are served by the builder itself (src/proxy.ts).
// With nothing set (this computer) it's /f/{funnel} and /a/{link name}/{funnel}.

import { HOST_ENV, oldLinksHosts } from "./hosts.ts";
import { ROOM_SLUG } from "./room/room.ts";

const trim = (v: string | undefined) => (v ?? "").replace(/\/+$/, "");

export const APP_URL = trim(process.env.NEXT_PUBLIC_APP_URL);
export const SITE_URL = trim(process.env.NEXT_PUBLIC_SITE_URL);
export const LINKS_URL = trim(process.env.NEXT_PUBLIC_LINKS_URL);

// Where one artist's pages are (address_of() in migration 0020). host: their own
// web address, while it's working. site: they're on the first artist's site.
export type Address = { handle: string | null; host: string | null; site: boolean };
// oldLinks: hosts the shared address used to be, so links to them in emails still count.
export type Urls = { app: string; site: string; links: string; oldLinks?: string[] };
const URLS: Urls = { app: APP_URL, site: SITE_URL, links: LINKS_URL, oldLinks: oldLinksHosts(HOST_ENV) };

// What goes in front of an artist's funnel addresses.
export function pageRoot(a: Address, { app, site, links }: Urls = URLS): string {
  if (a.host) return `https://${a.host}`;
  if (a.site) return site || "/f";
  return links ? `${links}/${a.handle}` : `${app}/a/${a.handle}`;
}

// The full address to share ("Live at …"). On this computer it starts with "/".
export const funnelUrl = (root: string, slug: string) => `${root}/${slug}`;
export const withoutHttp = (url: string) => url.replace(/^https?:\/\//, "");

// A funnel can use any address except these. The first artist's site sends every
// address it doesn't have itself to the builder, so its own pages are here (keep
// in step with jadenwakefield-site/public and its netlify.toml redirects), with
// the builder's: every artist has a privacy page.
export const RESERVED_ADDRESSES = [
  "home", "index", "404", "assets",
  "terms", "terms-of-service", "privacy", "privacy-policy", "refunds", "refund-policy",
  "list", "unlock", "api", "media",
  ROOM_SLUG, // every artist's room (docs/SIDE-STAGE.md)
];

// Why a funnel address can't be used, or null if it's fine.
export function addressProblem(slug: string): string | null {
  if (slug.length < 2 || slug.length > 60) return "Use 2 to 60 characters.";
  if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(slug)) return "Use only a to z, 0 to 9 and single dashes.";
  if (RESERVED_ADDRESSES.includes(slug)) return `"${slug}" is used for something else. Pick another.`;
  return null;
}

// ---------- links to funnel pages, found in an artist's words ------------------------

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

// Everywhere a funnel page can be. `base` is the builder's address, for this
// computer. `host` is the artist's own web address, if they've connected one.
function places(base: string, host: string | null | undefined, { site, links, oldLinks = [] }: Urls): string {
  return [site ? escape(site) : `${escape(base)}/f`, `${escape(base)}/a/[a-z0-9-]+`, links && `${escape(links)}/[a-z0-9-]+`, ...oldLinks.map((h) => `https://(?:www\\.)?${escape(h)}/[a-z0-9-]+`), host && `https://${escape(host)}`]
    .filter(Boolean)
    .join("|");
}

// Puts "m=<the email's id>" on links to funnel pages in an email, so the page
// knows which fan came back (migration 0018). The page takes it off the address
// again straight away.
export function markPageLinks(text: string, base: string, mark: string, host?: string | null, urls = URLS): string {
  const link = new RegExp(`((?:${places(base, host, urls)})/([a-z0-9-]+)(?:/[a-z0-9-]+)?)(?![\\w/-]|\\.\\w)(\\?(?:[\\w=&%.+-]*[\\w=&%+-])?)?`, "gi");
  return text.replace(link, (all, page: string, slug: string, query = "") => {
    // Their room too: the link in an email is how a fan gets in.
    if (RESERVED_ADDRESSES.includes(slug.toLowerCase()) && slug.toLowerCase() !== ROOM_SLUG) return all;
    const rest = query.slice(1).split("&").filter((q: string) => q && !q.startsWith("m="));
    return `${page}?${[...rest, mark].join("&")}`;
  });
}

// Which artist's pages an address belongs to: by link name, by their own web
// address, or (neither) the first artist's site.
export type Where = { handle?: string; host?: string };

// The funnel page a link goes to, or null if it isn't one of ours.
export function pageIn(url: string, base: string, host?: string | null, urls = URLS): { at: Where; slug: string; step: string | null } | null {
  const m = new RegExp(`^(${places(base, host, urls)})/([a-z0-9-]+)(?:/([a-z0-9-]+))?/?(?:[?#].*)?$`, "i").exec(url.trim());
  if (!m || RESERVED_ADDRESSES.includes(m[2].toLowerCase())) return null;
  const root = m[1].toLowerCase();
  const at: Where = host && root === `https://${host}` ? { host } : root === urls.site.toLowerCase() || root === `${base}/f`.toLowerCase() ? {} : { handle: root.slice(root.lastIndexOf("/") + 1) };
  return { at, slug: m[2].toLowerCase(), step: m[3]?.toLowerCase() ?? null };
}

// The builder's own address for a file, so it still loads through the first artist's site.
export function appUrl(path: string): string {
  return SITE_URL ? `${APP_URL}${path}` : path;
}

// Where a live page sends sign-ups and visits. Only the first artist's site has
// to reach across to the builder: every other address is the builder already.
export function apiUrl(path: string): string {
  const bare = (host: string) => host.replace(/^www\./, "");
  return SITE_URL && bare(window.location.host) === bare(new URL(SITE_URL).host) ? `${APP_URL}${path}` : path;
}
