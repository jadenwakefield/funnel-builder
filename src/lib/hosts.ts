// Which address did this visitor come through (docs/ADDRESSES.md)?
//
//   builder  the builder itself, or anything we don't treat specially
//   links    the address artists' links share, or used to: /mia/midnight
//   own      a web address an artist connected: fans.mia.com/midnight
//
// The builder is only ever at its own address. On the other two there's nothing
// but fan pages: no sign-in, no editor.

type Env = Record<string, string | undefined>;

// Written out one by one, so they also work where Next.js fills them in at build time.
export const HOST_ENV: Env = {
  NEXT_PUBLIC_APP_URL: process.env.NEXT_PUBLIC_APP_URL,
  NEXT_PUBLIC_SITE_URL: process.env.NEXT_PUBLIC_SITE_URL,
  NEXT_PUBLIC_LINKS_URL: process.env.NEXT_PUBLIC_LINKS_URL,
  URL: process.env.URL,
  BUILDER_HOSTS: process.env.BUILDER_HOSTS,
  OLD_LINKS_HOSTS: process.env.OLD_LINKS_HOSTS,
  DOMAIN_TARGET: process.env.DOMAIN_TARGET,
};

const hostOf = (url: string | undefined) => {
  try {
    return url ? new URL(url).hostname.toLowerCase() : "";
  } catch {
    return "";
  }
};
const bare = (host: string) => host.replace(/^www\./, "");
// "old.page, https://older.page/" -> ["old.page", "older.page"]
const listed = (v: string | undefined) => (v ?? "").split(",").map((h) => h.trim().toLowerCase().replace(/^https?:\/\//, "").replace(/[/:].*$/, "")).filter(Boolean).map(bare);

// Hosts that belong to us or to the hosting company, so no artist can connect them.
export function builderHosts(env: Env): string[] {
  // BUILDER_HOSTS: addresses the builder used to have, so old links keep working.
  return [hostOf(env.NEXT_PUBLIC_APP_URL), hostOf(env.NEXT_PUBLIC_SITE_URL), hostOf(env.URL), ...listed(env.BUILDER_HOSTS)].filter(Boolean).map(bare);
}
// OLD_LINKS_HOSTS: addresses artists' links used to share. They open the same
// pages as today's, so a link in a bio or on a poster never dies.
export const oldLinksHosts = (env: Env) => listed(env.OLD_LINKS_HOSTS);
export const linksHosts = (env: Env): string[] => [bare(hostOf(env.NEXT_PUBLIC_LINKS_URL)), ...oldLinksHosts(env)].filter(Boolean);

export const isHosting = (host: string) =>
  /(^|\.)(localhost|netlify\.app|vercel\.app)$/.test(host) || /^[\d.]+$/.test(host) || host.includes(":") || !host.includes(".");

// What an artist's record points to: {their code}.{DOMAIN_TARGET}. Empty: own
// web addresses are switched off.
export const domainTarget = (env: Env) => (env.DOMAIN_TARGET ?? "").trim().toLowerCase().replace(/^\.+|\.+$/g, "");

export type Visit = { kind: "builder" } | { kind: "links" } | { kind: "own"; host: string };

export function visitOf(hostHeader: string | null, env: Env): Visit {
  const host = (hostHeader ?? "").toLowerCase().replace(/:\d+$/, "");
  if (!host || isHosting(host) || builderHosts(env).includes(bare(host))) return { kind: "builder" };
  if (linksHosts(env).includes(bare(host))) return { kind: "links" };
  return domainTarget(env) ? { kind: "own", host } : { kind: "builder" };
}

// The page inside the builder that draws a fan's address, or null when there's
// nothing there. Files and the calls a live page makes go straight through.
export function fanPath(visit: Exclude<Visit, { kind: "builder" }>, path: string): string | "pass" | null {
  if (/^\/(_next|media)\//.test(path) || /^\/api\/(join|track|fan|room|room\/song\/[0-9a-f-]{36})$/.test(path)) return "pass";
  if (path.startsWith("/api/")) return null;
  const clean = path === "/" ? "" : path;
  if (visit.kind === "own") return `/d/${visit.host}${clean}`;
  return clean ? `/a${clean}` : null;
}
