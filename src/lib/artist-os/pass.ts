import { errors, jwtVerify } from "jose";

// The signed pass Artist OS makes (docs/ARTIST-OS-SIGN-IN.md has the format).
// Pure: no Next or database imports, so the tests can use it directly.

export const PASS_ISSUER = "artist-os";
export const PASS_AUDIENCE = "funnel-builder";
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
};

// The shared secret, or null when the feature is off. A short secret could be
// guessed, so it counts as off too.
export function passSecret(value: string | undefined): Uint8Array | null {
  const v = (value ?? "").trim();
  return v.length >= MIN_SECRET_LENGTH ? new TextEncoder().encode(v) : null;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

// Checks the signature, who made it, who it's for, its age and every field.
export async function readPass(token: string, secret: Uint8Array): Promise<{ pass: Pass } | { problem: "expired" | "bad" }> {
  try {
    const { payload } = await jwtVerify(token, secret, {
      algorithms: ["HS256"],
      issuer: PASS_ISSUER,
      audience: PASS_AUDIENCE,
      maxTokenAge: PASS_SECONDS,
      clockTolerance: CLOCK_SLACK,
      requiredClaims: ["sub", "jti", "iat", "exp"],
    });
    const { sub = "", jti = "", iat = 0, exp = 0, email, email_verified, name } = payload;
    if (exp - iat > PASS_SECONDS) return { problem: "bad" };
    if (!UUID.test(sub) || !UUID.test(jti)) return { problem: "bad" };
    if (typeof email !== "string" || email.length > 254 || !EMAIL.test(email)) return { problem: "bad" };
    return {
      pass: {
        passId: jti,
        expiresAt: new Date(exp * 1000),
        artistOsUserId: sub,
        email: email.toLowerCase(),
        emailConfirmed: email_verified === true, // anything but a real true is a no
        name: typeof name === "string" ? name.trim().slice(0, 120) || null : null,
      },
    };
  } catch (e) {
    return { problem: e instanceof errors.JWTExpired ? "expired" : "bad" };
  }
}
