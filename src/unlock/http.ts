import "server-only";
import type { z } from "zod";

// Shared bits for the /unlock/api routes (each is its own Netlify function).
// Errors are { error: { code, message } } with a matching status; the
// message is safe to show the buyer.

export function fail(code: string, message: string, status = 400): Response {
  return Response.json({ error: { code, message } }, { status, headers: { "cache-control": "no-store" } });
}

export function ok(data: unknown): Response {
  return Response.json(data, { headers: { "cache-control": "no-store" } });
}

export async function readBody<T extends z.ZodType>(request: Request, schema: T): Promise<z.infer<T> | null> {
  const raw = await request.json().catch(() => null);
  const parsed = schema.safeParse(raw);
  return parsed.success ? parsed.data : null;
}

// A simple per-address limit, per running copy of the function. It won't stop
// a determined attacker across many copies (Stripe Radar and the per-lead
// order limit in the checkout route do that); it stops a stuck button or a
// script hammering one copy.
const hits = new Map<string, number[]>();

export function tooMany(request: Request, bucket: string, max: number, windowMs = 10 * 60_000): boolean {
  const ip = request.headers.get("x-nf-client-connection-ip") || request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";
  const key = `${bucket}:${ip}`;
  const now = Date.now();
  const recent = (hits.get(key) ?? []).filter((t) => now - t < windowMs);
  recent.push(now);
  hits.set(key, recent);
  if (hits.size > 5000) hits.clear(); // don't grow forever
  return recent.length > max;
}
