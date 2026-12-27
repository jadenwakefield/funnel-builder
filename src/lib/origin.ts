import "server-only";
import { createHash } from "node:crypto";
import { isHosting } from "@/lib/hosts";
import { APP_URL, SITE_URL } from "@/lib/site";

// Public routes that live pages post to (/api/join, /api/track, /api/fan). Pages on
// the shared address or an artist's own web address post to that same address. Only
// the first artist's site (SITE_URL, with or without www) reaches across to the
// builder, so it's the one other site allowed.

function siteOrigins(): string[] {
  if (!SITE_URL) return [];
  const site = new URL(SITE_URL);
  const bare = site.host.replace(/^www\./, "");
  return [site.origin, `${site.protocol}//www.${bare}`, `${site.protocol}//${bare}`];
}

// CORS headers for the artist's site, or none (same-origin posts need none).
export function cors(request: Request): Record<string, string> {
  const origin = request.headers.get("origin") ?? "";
  return siteOrigins().includes(origin) ? { "access-control-allow-origin": origin, vary: "Origin" } : {};
}

// Did this post come from a live page: the first artist's site, the builder
// itself, or the address it was sent to? Not from a test copy of the builder on
// the hosting company's own address: those visits aren't fans.
export function fromLivePage(request: Request): boolean {
  const origin = request.headers.get("origin");
  if (!origin) return false;
  if (siteOrigins().includes(origin)) return true;
  if (APP_URL && origin === new URL(APP_URL).origin) return true;
  try {
    const { host, hostname } = new URL(origin);
    return host === request.headers.get("host") && !(APP_URL && isHosting(hostname));
  } catch {
    return false;
  }
}

// The connection's address, hashed so it is never stored as it is.
// `salt` makes hashes for different uses (and days) unrelated.
export function ipHash(request: Request, salt = ""): string | null {
  const ip = (request.headers.get("x-forwarded-for") ?? "").split(",")[0].trim() || request.headers.get("x-real-ip") || "";
  if (!ip) return null;
  return createHash("sha256").update(`${ip}:${salt}${process.env.SUPABASE_SERVICE_ROLE_KEY}`).digest("hex").slice(0, 32);
}
