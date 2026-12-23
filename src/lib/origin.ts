import "server-only";
import { createHash } from "node:crypto";
import { APP_URL, SITE_URL } from "@/lib/site";

// Public routes that live pages post to (/api/join, /api/track). The page is
// shown through the artist's own site (SITE_URL), so posts come from there:
// allow that one site (with or without www), nothing else.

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

// Did this post come from a live page: the artist's site, the builder itself,
// or (on this computer, with neither set) the same host?
export function fromLivePage(request: Request): boolean {
  const origin = request.headers.get("origin");
  if (!origin) return false;
  if (siteOrigins().includes(origin)) return true;
  if (APP_URL) return origin === new URL(APP_URL).origin;
  try {
    return new URL(origin).host === request.headers.get("host");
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
