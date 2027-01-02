import { errors, jwtVerify, SignJWT } from "jose";
import { homeOf, readMenu, type Menu } from "./menu.ts";

// The signed pass Artist OS makes (docs/ARTIST-OS-SIGN-IN.md has the format).
// Pure: no Next or database imports, so the tests can use it directly.

export const PASS_ISSUER = "artist-os";
export const PASS_AUDIENCE = "funnel-builder";
// Reading counts has its own audience, so a sign-in pass can't read fans and
// this one can't sign anyone in.
export const FANS_AUDIENCE = "funnel-builder-fans";
// Reading the names has its own too, so a pass for counting can't read them.
export const LIST_AUDIENCE = "funnel-builder-list";
// One Sign out: each app signs them out and sends them past the other. These can
// only sign out, and only the artist they name.
export const OUT_AUDIENCE = "funnel-builder-out"; // from Artist OS to here
const THEIR_OUT_AUDIENCE = "artist-os-out"; // from here to Artist OS
export const PASS_SECONDS = 60;
const CLOCK_SLACK = 5; // seconds the two servers' clocks may differ
export const MIN_SECRET_LENGTH = 32;

export type Pass = {
  passId: string;
  expiresAt: Date;
  artistOsUserId: string;
  email: string;
  emailConfirmed: boolean;
  name: string | null;
  menu: Menu | null; // Artist OS's own menu (menu.ts)
};

// The shared secret, or null when the feature is off. A short secret could be
// guessed, so it counts as off too.
export function passSecret(value: string | undefined): Uint8Array | null {
  const v = (value ?? "").trim();
  return v.length >= MIN_SECRET_LENGTH ? new TextEncoder().encode(v) : null;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

// What every pass must get right: the signature, who made it, who it's for and
// its age. Throws if jose refuses it; null if it's signed but not as agreed.
async function verify(token: string, secret: Uint8Array, audience: string) {
  const { payload } = await jwtVerify(token, secret, {
    algorithms: ["HS256"],
    issuer: PASS_ISSUER,
    audience,
    maxTokenAge: PASS_SECONDS,
    clockTolerance: CLOCK_SLACK,
    requiredClaims: ["sub", "jti", "iat", "exp"],
  });
  const { sub = "", jti = "", iat = 0, exp = 0 } = payload;
  if (exp - iat > PASS_SECONDS || !UUID.test(sub) || !UUID.test(jti)) return null;
  return { sub, jti, exp, claims: payload };
}

// A pass for reading an artist's fan counts: their Artist OS id, or null.
export async function readFansPass(token: string, secret: Uint8Array): Promise<string | null> {
  return verify(token, secret, FANS_AUDIENCE).then((p) => p?.sub ?? null, () => null);
}

// A pass for showing an artist their own sign-ups: their Artist OS id, or null.
export async function readListPass(token: string, secret: Uint8Array): Promise<string | null> {
  return verify(token, secret, LIST_AUDIENCE).then((p) => p?.sub ?? null, () => null);
}

// A pass for signing out: who, and the Artist OS address to go back to.
export async function readOutPass(token: string, secret: Uint8Array): Promise<{ artistOsUserId: string; home: string } | null> {
  const p = await verify(token, secret, OUT_AUDIENCE).catch(() => null);
  const home = homeOf(p?.claims.home);
  return p && home ? { artistOsUserId: p.sub, home } : null;
}

export const makeTheirOutPass = (artistOsUserId: string, secret: Uint8Array): Promise<string> =>
  new SignJWT({}).setProtectedHeader({ alg: "HS256" }).setIssuer("funnel-builder").setAudience(THEIR_OUT_AUDIENCE).setSubject(artistOsUserId).setJti(crypto.randomUUID()).setIssuedAt().setExpirationTime(`${PASS_SECONDS}s`).sign(secret);

// A pass for signing in, with every field checked.
export async function readPass(token: string, secret: Uint8Array): Promise<{ pass: Pass } | { problem: "expired" | "bad" }> {
  try {
    const good = await verify(token, secret, PASS_AUDIENCE);
    if (!good) return { problem: "bad" };
    const { sub, jti, exp } = good;
    const { email, email_verified, name, menu } = good.claims;
    if (typeof email !== "string" || email.length > 254 || !EMAIL.test(email)) return { problem: "bad" };
    return {
      pass: {
        passId: jti,
        expiresAt: new Date(exp * 1000),
        artistOsUserId: sub,
        email: email.toLowerCase(),
        emailConfirmed: email_verified === true, // anything but a real true is a no
        name: typeof name === "string" ? name.trim().slice(0, 120) || null : null,
        menu: readMenu(menu),
      },
    };
  } catch (e) {
    return { problem: e instanceof errors.JWTExpired ? "expired" : "bad" };
  }
}
