import assert from "node:assert/strict";
import test from "node:test";
import { addProspect, note, notionConfig, type Musician, type Notion } from "../notion/prospects.ts";

const id = "ffa2496c-b8a2-4f18-a87b-6bd7dd9ef049";
const on = { NOTION_TOKEN: "ntn_x", NOTION_PROSPECTS: `${id}:${id}`, NEXT_PUBLIC_SUPABASE_URL: "https://x.supabase.co" };
const sam: Musician = { email: "sam@fan.test", name: " Sam ", city: "Byron", funnel: "Inner Circle", from: "DM", at: "2026-12-30T10:00:00Z" };
const notion: Notion = { token: "ntn_x", api: "http://n", artist: id, list: id };

test("it's off unless both settings are right, and never real from this computer", () => {
  assert.equal(notionConfig(on)?.api, "https://api.notion.com");
  assert.equal(notionConfig({ ...on, NOTION_TOKEN: "" }), null);
  assert.equal(notionConfig({ ...on, NOTION_PROSPECTS: "nope" }), null);
  const here = { ...on, NEXT_PUBLIC_SUPABASE_URL: "http://127.0.0.1:54321" };
  assert.equal(notionConfig(here), null);
  assert.equal(notionConfig({ ...here, NOTION_API_URL: "https://api.notion.com" }), null);
  assert.equal(notionConfig({ ...here, NOTION_API_URL: "http://127.0.0.1:3600/" })?.api, "http://127.0.0.1:3600");
});

test("the note says where they came from", () => {
  assert.equal(note(sam), 'Ticked "I make music too" on Inner Circle, 30 Dec 2026. Came from: DM. City: Byron.');
  assert.equal(note({ ...sam, funnel: null, from: null, city: null }), 'Ticked "I make music too" on a fan page, 30 Dec 2026.');
});

function fake(found: { id: string }[], status = 200) {
  const calls: { method: string; path: string; body: Record<string, unknown> }[] = [];
  const f = (async (url: string, init: RequestInit) => {
    calls.push({ method: init.method!, path: url.replace("http://n/v1/", ""), body: JSON.parse(init.body as string) });
    return new Response(JSON.stringify(status === 200 ? { results: found } : { code: "validation_error", message: "sam@fan.test is bad" }), { status });
  }) as unknown as typeof fetch;
  return { f, calls };
}

test("someone new gets a row", async () => {
  const { f, calls } = fake([]);
  assert.equal(await addProspect(notion, sam, f), "added");
  assert.equal(calls[1].path, "pages");
  const p = calls[1].body.properties as Record<string, { title?: { text: { content: string } }[]; select?: { name: string } }>;
  assert.equal(p.Name.title![0].text.content, "Sam");
  assert.deepEqual([p.Source, p.Status, p.Warmth].map((x) => x.select!.name), ["Fan funnel", "Not contacted", "Warm"]);
});

test("someone who's there already keeps their row, and gets a note inside it", async () => {
  const { f, calls } = fake([{ id: "p1" }]);
  assert.equal(await addProspect(notion, sam, f), "noted");
  assert.deepEqual(calls.map((c) => `${c.method} ${c.path}`), [`POST data_sources/${id}/query`, "PATCH blocks/p1/children"]);
});

test("a refusal never repeats the fan's details", async () => {
  await assert.rejects(addProspect(notion, sam, fake([], 400).f), (e: Error) => e.message === "400 validation_error");
});
