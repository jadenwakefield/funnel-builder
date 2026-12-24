import { createHmac, timingSafeEqual } from "node:crypto";

// Resend signs its delivery reports the Svix way: HMAC-SHA256 of
// "{id}.{timestamp}.{raw body}" with the secret (whsec_ + base64), sent as
// "v1,{base64}". More than one signature can come, separated by spaces, while a
// secret is being changed. Reports older than 5 minutes are refused.

const FIVE_MINUTES = 5 * 60;

export function sign(secret: string, id: string, timestamp: string, body: string): string {
  const key = Buffer.from(secret.replace(/^whsec_/, ""), "base64");
  return `v1,${createHmac("sha256", key).update(`${id}.${timestamp}.${body}`).digest("base64")}`;
}

export function verifySignature(secret: string, headers: Headers, body: string, now = Date.now()): boolean {
  const id = headers.get("svix-id");
  const timestamp = headers.get("svix-timestamp");
  const given = headers.get("svix-signature");
  if (!secret.trim() || !id || !timestamp || !given || !/^\d+$/.test(timestamp)) return false;
  if (Math.abs(now / 1000 - Number(timestamp)) > FIVE_MINUTES) return false;
  const want = Buffer.from(sign(secret.trim(), id, timestamp, body));
  return given.split(" ").some((s) => {
    const got = Buffer.from(s);
    return got.length === want.length && timingSafeEqual(got, want);
  });
}

// What a report means for us. "delivered" and "failed" only change the record;
// the rest stop emails to that fan (email_event, migration 0012).
export function readReport(raw: unknown): { message: string; type: "delivered" | "bounced" | "complained" | "failed" | "suppressed"; provider: string | null; detail: string | null } | null {
  const e = raw as { type?: string; data?: { email_id?: string; tags?: Record<string, string> | { name: string; value: string }[]; bounce?: { type?: string; message?: string }; failed?: { reason?: string } } } | null;
  const tags = e?.data?.tags;
  const message = Array.isArray(tags) ? tags.find((t) => t.name === "message")?.value : tags?.message;
  if (!message || !/^[0-9a-f-]{36}$/i.test(message)) return null; // not one of ours
  const base = { message, provider: e?.data?.email_id ?? null };
  switch (e?.type) {
    case "email.delivered":
      return { ...base, type: "delivered", detail: null };
    case "email.complained":
      return { ...base, type: "complained", detail: "marked as spam" };
    case "email.suppressed":
      return { ...base, type: "suppressed", detail: "on Resend's do-not-send list" };
    case "email.failed":
      return { ...base, type: "failed", detail: e.data?.failed?.reason ?? "failed" };
    case "email.bounced":
      // A full inbox isn't a dead address: only a permanent bounce stops emails.
      return { ...base, type: e.data?.bounce?.type === "Permanent" ? "bounced" : "failed", detail: e.data?.bounce?.message ?? "bounced" };
    default:
      return null;
  }
}
