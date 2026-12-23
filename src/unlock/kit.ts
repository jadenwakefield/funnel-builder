import "server-only";

// Not used yet: waits for each artist's own Kit (phase E). One shared key would
// put every artist's fans in one Kit account. Until then fans go to the Fans list.

// Kit (ConvertKit) API v4: https://developers.kit.com/api-reference
// Header X-Kit-Api-Key. POST /v4/subscribers adds or updates by email
// (active straight away). Tags are added by id, so names are looked up once
// with POST /v4/tags, which returns the existing tag when the name is taken.
// Errors: { errors: ["..."] }. 120 requests a minute per key.

const BASE = "https://api.kit.com/v4";

export const TAGS = {
  optin: "unlock: opted in",
  listener: "unlock: listener",
  artist: "unlock: artist",
  tripwire: "unlock: tripwire buyer",
  bump: "unlock: bump buyer",
  oto: "unlock: upsell buyer",
  otoDeclined: "unlock: upsell declined",
} as const;

async function call<T>(key: string, path: string, body: unknown): Promise<T> {
  const res = await fetch(BASE + path, {
    method: "POST",
    headers: { "X-Kit-Api-Key": key, "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(8_000),
    cache: "no-store",
  });
  const json = (await res.json().catch(() => null)) as (T & { errors?: string[] }) | null;
  if (!res.ok || !json) throw new Error(`Kit ${res.status}: ${json?.errors?.join("; ") || "no response"}`);
  return json;
}

const tagIds = new Map<string, number>();
async function tagId(key: string, name: string): Promise<number> {
  const hit = tagIds.get(name);
  if (hit) return hit;
  const r = await call<{ tag: { id: number } }>(key, "/tags", { name });
  tagIds.set(name, r.tag.id);
  return r.tag.id;
}

// "skipped" when no key is set (e.g. local testing). Throws on a Kit error.
export async function kitTag(key: string, email: string, tags: string[]): Promise<"ok" | "skipped"> {
  if (!key) return "skipped";
  for (const name of tags) {
    await call(key, `/tags/${await tagId(key, name)}/subscribers`, { email_address: email });
  }
  return "ok";
}

export async function kitSubscribe(key: string, email: string, tags: string[]): Promise<"ok" | "skipped"> {
  if (!key) return "skipped";
  await call(key, "/subscribers", { email_address: email });
  return kitTag(key, email, tags);
}
