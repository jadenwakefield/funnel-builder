import { createCipheriv, createDecipheriv, hkdfSync, randomBytes } from "node:crypto";

// Scrambles an artist's Kit key before it's saved, so a copy of the database
// alone can't use it. The secret is made from the server's own database key, so
// there's nothing extra to set up. If that key is ever changed, artists connect
// Kit again. No imports from the app, so it can be tested alone.

const secretFor = (server: string) => Buffer.from(hkdfSync("sha256", server, "funnel-builder", "kit-key", 32));

// The artist's id is mixed in: one artist's saved key can't be used as another's.
export function seal(text: string, server: string, artist: string): string {
  const iv = randomBytes(12);
  const c = createCipheriv("aes-256-gcm", secretFor(server), iv).setAAD(Buffer.from(artist));
  const body = Buffer.concat([c.update(text, "utf8"), c.final()]);
  return ["v1", ...[iv, c.getAuthTag(), body].map((p) => p.toString("base64url"))].join(".");
}

// Null when it can't be read: changed, someone else's, or the server's key is new.
export function unseal(sealed: string, server: string, artist: string): string | null {
  const [v, iv, tag, body] = sealed.split(".");
  if (v !== "v1" || !iv || !tag || !body) return null;
  try {
    const d = createDecipheriv("aes-256-gcm", secretFor(server), Buffer.from(iv, "base64url"), { authTagLength: 16 });
    d.setAAD(Buffer.from(artist)).setAuthTag(Buffer.from(tag, "base64url"));
    return Buffer.concat([d.update(Buffer.from(body, "base64url")), d.final()]).toString("utf8");
  } catch {
    return null;
  }
}
