// Puts fans who ticked "I make music too" in the artist's own Notion database
// (docs/MAKES-MUSIC.md). No imports from the app, so it can be tested alone.

export type Notion = { token: string; api: string; artist: string; list: string };
export type Musician = { email: string; name: string | null; city: string | null; funnel: string | null; from: string | null; at: string };

const local = (url: string | undefined) => /^http:\/\/(127\.0\.0\.1|localhost)(:|\/|$)/.test(url ?? "");
const VERSION = "2026-12-01";

// NOTION_PROSPECTS is "artist's id:Notion data source id". One artist, on purpose:
// it's Jaden's coaching list, not a feature for everyone. Null = off.
// With a database on this computer, it only ever goes to a pretend Notion.
export function notionConfig(env: Record<string, string | undefined>): Notion | null {
  const token = (env.NOTION_TOKEN ?? "").trim();
  const [artist = "", list = ""] = (env.NOTION_PROSPECTS ?? "").trim().split(":");
  if (!token || ![artist, list].every((id) => /^[0-9a-f-]{32,36}$/i.test(id))) return null;
  if (local(env.NEXT_PUBLIC_SUPABASE_URL)) return local(env.NOTION_API_URL) ? { token, artist, list, api: env.NOTION_API_URL!.replace(/\/+$/, "") } : null;
  return { token, artist, list, api: "https://api.notion.com" };
}

const day = new Intl.DateTimeFormat("en-AU", { day: "numeric", month: "short", year: "numeric", timeZone: "Australia/Sydney" });
const line = (s: string | null) => (s ?? "").replace(/\s+/g, " ").trim().slice(0, 200);
const words = (content: string) => [{ type: "text", text: { content } }];

export function note(m: Musician): string {
  return [`Ticked "I make music too" on ${line(m.funnel) || "a fan page"}, ${day.format(new Date(m.at))}.`, m.from && `Came from: ${line(m.from)}.`, m.city && `City: ${line(m.city)}.`].filter(Boolean).join(" ");
}

export const row = (m: Musician) => ({
  Name: { title: words(line(m.name) || m.email) },
  Email: { rich_text: words(m.email) },
  Source: { select: { name: "Fan funnel" } },
  Status: { select: { name: "Not contacted" } },
  Warmth: { select: { name: "Warm" } },
  "Next Step": { rich_text: words("Ask about their music in the DM") },
  Notes: { rich_text: words(note(m)) },
});

// Someone who's in there already keeps their row exactly as it is. The note goes
// inside their page instead, so nothing the artist wrote is touched.
export async function addProspect(n: Notion, m: Musician, fetchFn: typeof fetch = fetch): Promise<"added" | "noted"> {
  const call = async (method: string, path: string, body: unknown) => {
    const res = await fetchFn(`${n.api}/v1/${path}`, {
      method,
      headers: { authorization: `Bearer ${n.token}`, "notion-version": VERSION, "content-type": "application/json" },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(10_000),
    });
    const json = (await res.json().catch(() => null)) as { code?: string; results?: { id: string }[] } | null;
    if (!res.ok || !json) throw new Error(`${res.status} ${json?.code ?? ""}`.trim()); // the code only: messages can repeat the fan's details
    return json;
  };
  const { results } = await call("POST", `data_sources/${n.list}/query`, { filter: { property: "Email", rich_text: { equals: m.email } }, page_size: 1 });
  if (!results) throw new Error("no results");
  if (results[0]) {
    await call("PATCH", `blocks/${results[0].id}/children`, { children: [{ object: "block", type: "paragraph", paragraph: { rich_text: words(note(m)) } }] });
    return "noted";
  }
  await call("POST", "pages", { parent: { type: "data_source_id", data_source_id: n.list }, properties: row(m) });
  return "added";
}
