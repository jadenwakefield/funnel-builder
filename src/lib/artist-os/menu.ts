import { jwtVerify, SignJWT } from "jose";

// Artist OS's own menu, so both apps have the same one (docs/ONE-APP-PLAN.md,
// Step A). It arrives inside the signed pass (sosa-portal src/lib/funnels-menu.ts
// makes it) and is kept in a signed cookie until they sign out. Each click on
// Funnels over there brings a fresh one.
//
// Pure: no Next or database imports, so the tests can use it directly.

export type SentRow = { l: string; i: string; h?: string; x?: 1; r?: SentRow[]; f?: 1 };
export type SentRelease = { t: string; h: string; d: string | null };
export type Menu = {
  home: string;
  name: string;
  seal: boolean;
  light: boolean;
  hidden: boolean;
  rows: SentRow[];
  foot: SentRow[];
  tabs: string[];
  releases: SentRelease[];
  tz: string;
};

export const MENU_COOKIE = "artist-os";
export const HIDE_COOKIE = "menu"; // they've put the menu away: the same name Artist OS uses
const AUDIENCE = "funnel-builder-menu";
export const MENU_DAYS = 400; // as long as a browser will keep a cookie

const text = (v: unknown, max: number): string => (typeof v === "string" ? v.trim().slice(0, max) : "");
// A page in Artist OS: a path and nothing else, so it can't lead anywhere new.
const isPath = (v: unknown): v is string => typeof v === "string" && v.length < 200 && /^\/(?![/\\])[\w\-./?=&%]*$/.test(v);
const list = (v: unknown, max: number): unknown[] => (Array.isArray(v) ? v.slice(0, max) : []);

function zone(v: unknown): string {
  try {
    return new Intl.DateTimeFormat("en", { timeZone: text(v, 60) }).resolvedOptions().timeZone;
  } catch {
    return "Australia/Sydney";
  }
}

export function homeOf(v: unknown): string | null {
  try {
    const u = new URL(String(v));
    return u.origin === v && (u.protocol === "https:" || u.hostname === "localhost") ? u.origin : null;
  } catch {
    return null;
  }
}

function readRow(v: unknown, deep = true): SentRow | null {
  const r = (v ?? {}) as Record<string, unknown>;
  const [l, i] = [text(r.l, 40), text(r.i, 20)];
  if (!l) return null;
  if (r.f === 1) return { l, i, f: 1 };
  if (Array.isArray(r.r)) return deep ? { l, i, r: readRows(r.r, 12, false) } : null;
  if (r.x === 1) return typeof r.h === "string" && r.h.length < 300 && /^https:\/\/\S+$/.test(r.h) ? { l, i, h: r.h, x: 1 } : null;
  return isPath(r.h) ? { l, i, h: r.h } : null;
}
const readRows = (v: unknown, max: number, deep = true) => list(v, max).map((r) => readRow(r, deep)).filter((r) => r !== null);

// What came in the pass, with anything that isn't as agreed left out. Null: no
// menu (an older Artist OS), and the builder shows its own.
export function readMenu(v: unknown): Menu | null {
  const m = (v ?? {}) as Record<string, unknown>;
  const home = homeOf(m.home);
  const rows = readRows(m.rows, 24);
  if (!home || !rows.some((r) => r.f)) return null;
  return {
    home,
    name: text(m.name, 60),
    seal: m.seal === true,
    light: m.light === true,
    hidden: m.hidden === true,
    rows,
    foot: readRows(m.foot, 6, false),
    tz: zone(m.tz),
    tabs: list(m.tabs, 4).filter(isPath),
    releases: list(m.releases, 8).flatMap((r) => {
      const { t, h, d } = (r ?? {}) as Record<string, unknown>;
      return text(t, 60) && isPath(h) ? [{ t: text(t, 60), h, d: typeof d === "string" && /^\d{4}-\d\d-\d\d$/.test(d) ? d : null }] : [];
    }),
  };
}

export const sealMenu = (menu: Menu, artistOsUserId: string, secret: Uint8Array): Promise<string> =>
  new SignJWT({ menu }).setProtectedHeader({ alg: "HS256" }).setIssuer("funnel-builder").setAudience(AUDIENCE).setSubject(artistOsUserId).setIssuedAt().sign(secret);

export async function openMenu(cookie: string | undefined, secret: Uint8Array | null): Promise<{ menu: Menu; artistOsUserId: string } | null> {
  if (!cookie || !secret) return null;
  try {
    const { payload } = await jwtVerify(cookie, secret, { algorithms: ["HS256"], issuer: "funnel-builder", audience: AUDIENCE, requiredClaims: ["sub"] });
    const menu = readMenu(payload.menu);
    return menu ? { menu, artistOsUserId: payload.sub! } : null;
  } catch {
    return null;
  }
}
