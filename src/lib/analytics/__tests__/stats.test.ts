// Run: npm run test:analytics (Node's own test runner, types stripped natively).
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  VISIT_GAP_MS,
  averageSeconds,
  conversionRate,
  formatDuration,
  formatPercent,
  funnelNumbers,
  isBot,
  nextVisit,
  parseRange,
  parseTrackBody,
  rangeStart,
} from "../stats.ts";
import { biggestDrop, daysOf, pathOf, pressesOf, safeZone, sourcesOf, taggedLink, testOf, todayIn, type ActionRow } from "../report.ts";
import { sourceName, sourceOf, tidy } from "../source.ts";

const A = "11111111-1111-4111-8111-111111111111";
const B = "22222222-2222-4222-8222-222222222222";
const F = "33333333-3333-4333-8333-333333333333";
const S1 = "44444444-4444-4444-8444-444444444444";
const S2 = "55555555-5555-4555-8555-555555555555";

test("parseRange: 7d and all are kept, anything else is 30 days", () => {
  assert.equal(parseRange("7d"), "7d");
  assert.equal(parseRange("all"), "all");
  assert.equal(parseRange("30d"), "30d");
  assert.equal(parseRange(undefined), "30d");
  assert.equal(parseRange("1y"), "30d");
  assert.equal(parseRange(["7d"]), "30d");
});

test("rangeStart: counts back whole days, all time has no start", () => {
  const now = new Date("2026-12-22T10:00:00Z");
  assert.equal(rangeStart("7d", now)?.toISOString(), "2026-12-15T10:00:00.000Z");
  assert.equal(rangeStart("30d", now)?.toISOString(), "2026-11-22T10:00:00.000Z");
  assert.equal(rangeStart("all", now), null);
});

test("isBot: real phone and desktop browsers pass", () => {
  assert.equal(isBot("Mozilla/5.0 (iPhone; CPU iPhone OS 18_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.2 Mobile/15E148 Safari/604.1"), false);
  assert.equal(isBot("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36"), false);
  assert.equal(isBot("Mozilla/5.0 (Linux; Android 15) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0 Mobile Safari/537.36 Instagram 360.0"), false);
});

test("isBot: link previews, crawlers, scripts and empty agents are skipped", () => {
  for (const ua of [
    "facebookexternalhit/1.1 (+http://www.facebook.com/externalhit_uatext.php)",
    "WhatsApp/2.23.20.0",
    "Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)",
    "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) HeadlessChrome/120.0 Safari/537.36",
    "curl/8.4.0",
    "python-requests/2.31",
    "",
    null,
    undefined,
  ]) {
    assert.equal(isBot(ua), true, String(ua));
  }
});

test("nextVisit: same visit inside 30 minutes, a new one after", () => {
  let made = 0;
  const make = () => `new-${++made}`;
  const first = nextVisit(null, 1_000, make);
  assert.deepEqual(first, { id: "new-1", at: 1_000 });
  const soon = nextVisit(first, 1_000 + VISIT_GAP_MS - 1, make);
  assert.equal(soon.id, "new-1");
  const later = nextVisit(soon, soon.at + VISIT_GAP_MS, make);
  assert.equal(later.id, "new-2");
  // A clock that went backwards starts a fresh visit.
  assert.equal(nextVisit(later, later.at - 5, make).id, "new-3");
});

test("parseTrackBody: a view needs five ids", () => {
  assert.deepEqual(parseTrackBody({ t: "view", f: F, s: S1, vr: A, vs: B, v: A.toUpperCase() }), {
    t: "view",
    funnelId: F,
    stepId: S1,
    visitorId: A,
    visitId: B,
    viewId: A,
    source: "",
    campaign: "",
  });
  const tagged = parseTrackBody({ t: "view", f: F, s: S1, vr: A, vs: B, v: A, src: "TikTok", cmp: "Bio!" });
  assert.ok(tagged?.t === "view" && tagged.source === "tiktok" && tagged.campaign === "bio");
  assert.equal(parseTrackBody({ t: "view", f: F, s: S1, vr: A, vs: B }), null);
  assert.equal(parseTrackBody({ t: "view", f: "x", s: S1, vr: A, vs: B, v: A }), null);
});

test("parseTrackBody: time is rounded, at least 1 second, capped at 3 hours", () => {
  assert.deepEqual(parseTrackBody({ t: "time", v: A, sec: 41.6 }), { t: "time", viewId: A, seconds: 42 });
  assert.deepEqual(parseTrackBody({ t: "time", v: A, sec: 999_999 }), { t: "time", viewId: A, seconds: 10_800 });
  assert.equal(parseTrackBody({ t: "time", v: A, sec: 0 }), null);
  assert.equal(parseTrackBody({ t: "time", v: A, sec: "30" }), null);
  assert.equal(parseTrackBody({ t: "time", v: A, sec: Number.NaN }), null);
  assert.equal(parseTrackBody(null), null);
  assert.equal(parseTrackBody("view"), null);
  assert.equal(parseTrackBody({ t: "click" }), null);
});

test("averageSeconds and conversionRate: nothing to divide by gives null", () => {
  assert.equal(averageSeconds(90, 3), 30);
  assert.equal(averageSeconds(0, 0), null);
  assert.equal(conversionRate(1, 4), 0.25);
  assert.equal(conversionRate(3, 0), null);
});

test("formatDuration and formatPercent", () => {
  assert.equal(formatDuration(null), "–");
  assert.equal(formatDuration(42.4), "42s");
  assert.equal(formatDuration(65), "1m 05s");
  assert.equal(formatDuration(3_725), "1h 02m");
  assert.equal(formatPercent(null), "–");
  assert.equal(formatPercent(0), "0%");
  assert.equal(formatPercent(0.25), "25%");
  assert.deepEqual([0.0997, 0.998, 1].map(formatPercent), ["10%", "99%", "100%"]);
  assert.equal(formatPercent(0.0333), "3.3%");
});

test("funnelNumbers: funnel totals, pages in order, sign-ups per page", () => {
  const rows = [
    { funnel_id: F, step_id: null, views: "6", visitors: "4", visits: "5", seconds: "300" },
    { funnel_id: F, step_id: S1, views: "5", visitors: "4", visits: "5", seconds: "250" },
    { funnel_id: F, step_id: S2, views: "1", visitors: "1", visits: "1", seconds: "50" },
    { funnel_id: B, step_id: null, views: "99", visitors: "99", visits: "99", seconds: "99" },
  ];
  const signups = [
    { funnel_id: F, step_id: S1 },
    { funnel_id: F, step_id: S1 },
    { funnel_id: B, step_id: S1 },
  ];
  const out = funnelNumbers(F, [{ id: S1, name: "Watch" }, { id: S2, name: "Thanks" }], rows, signups);
  assert.equal(out.visitors, 4);
  assert.equal(out.views, 6);
  assert.equal(out.visits, 5);
  assert.equal(out.signups, 2);
  assert.equal(out.avgSeconds, 60); // 300 seconds over 5 visits
  assert.equal(out.conversion, 0.5);
  assert.deepEqual(
    out.pages.map((p) => [p.name, p.visitors, p.views, p.signups, p.avgSeconds, p.conversion]),
    [
      ["Watch", 4, 5, 2, 50, 0.5],
      ["Thanks", 1, 1, 0, 50, 0],
    ],
  );
});

test("funnelNumbers: no visits yet, and pages that were removed", () => {
  const gone = "66666666-6666-4666-8666-666666666666";
  const out = funnelNumbers(F, [{ id: S1, name: "Watch" }], [{ funnel_id: F, step_id: gone, views: 2, visitors: 2, visits: 2, seconds: 10 }], [{ funnel_id: F, step_id: S2 }]);
  assert.equal(out.visitors, 0);
  assert.equal(out.avgSeconds, null);
  assert.equal(out.conversion, null);
  assert.equal(out.signups, 1);
  assert.deepEqual(
    out.pages.map((p) => [p.stepId, p.name]),
    [
      [S1, "Watch"],
      [gone, "Removed page"],
      [S2, "Removed page"],
    ],
  );
});

const PHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 26_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148";
const from = (search: string, referrer = "", ua = PHONE) => sourceOf(search, referrer, ua, ["www.artist.com"]);

test("sourceOf: the artist's own tag wins, then the app, then the site's name", () => {
  assert.deepEqual(from("?from=Instagram&campaign=Summer Tour!", "https://t.co/x"), { source: "instagram", campaign: "summer tour" });
  assert.deepEqual(from("?utm_source=ig&utm_campaign=bio"), { source: "instagram", campaign: "bio" });
  assert.equal(from("", "https://l.facebook.com/", PHONE + " Instagram 400.0").source, "instagram");
  assert.equal(from("", "https://l.instagram.com/?u=secret").source, "instagram");
  assert.equal(from("", "https://www.google.com.au/").source, "google");
  assert.equal(from("", "https://blog.example.org/my/private/page?id=9").source, "blog.example.org");
  assert.equal(from("", "https://artist.com/shows").source, "your website");
  assert.equal(from("").source, "direct");
  assert.equal(from("", "https://notinstagram.com/").source, "notinstagram.com");
});

test("tidy: always fits the database's check", () => {
  for (const v of ["  <b>Hi</b> ", "Zoë's Ad", "-x", "ä", "a".repeat(99), "a b".repeat(30)]) {
    const s = tidy(v, 40);
    assert.ok(s === "" || /^[a-z0-9][a-z0-9 ._-]{0,39}$/.test(s), JSON.stringify(s));
  }
  assert.equal(tidy(5, 40), "");
  assert.equal(sourceName("tiktok"), "TikTok");
  assert.equal(sourceName(sourceOf("?from=friend", "", "", []).source), "Shared by a fan");
  assert.equal(sourceName("blog.example.org"), "blog.example.org");
  assert.equal(sourceName("sydney show"), "Sydney show");
});

test("nextVisit keeps where the visit started", () => {
  const start = { ...nextVisit(null, 1_000, () => "v1"), from: { source: "tiktok", campaign: "bio" } };
  assert.deepEqual(nextVisit(start, 2_000, () => "v2"), { id: "v1", at: 2_000, from: { source: "tiktok", campaign: "bio" } });
  assert.equal(nextVisit(start, 1_000 + VISIT_GAP_MS, () => "v2").from, undefined);
});

test("parseTrackBody: actions are from the list and their text is cut short", () => {
  assert.deepEqual(parseTrackBody({ t: "do", v: A, a: "click", b: "b1", l: " Tickets " }), { t: "do", viewId: A, action: "click", blockId: "b1", label: "Tickets" });
  assert.deepEqual(parseTrackBody({ t: "do", v: A, a: "play" }), { t: "do", viewId: A, action: "play", blockId: "", label: "" });
  assert.equal(parseTrackBody({ t: "do", v: A, a: "view" }), null);
  assert.equal(parseTrackBody({ t: "do", v: "x", a: "play" }), null);
  const long = parseTrackBody({ t: "do", v: A, a: "click", b: "b".repeat(99), l: "l".repeat(99) });
  assert.ok(long?.t === "do" && long.blockId.length === 40 && long.label.length === 80);
});

const act = (type: ActionRow["type"], visitors: number, block_id: string | null = null, label: string | null = null): ActionRow => ({ funnel_id: F, type, block_id, label, visitors });
const blk = (type: string, more = {}) => ({ id: type, type, props: {}, style: {}, ...more }) as never;

test("pathOf: a step shows if the funnel has it, even at zero", () => {
  const funnel = { steps: [{ blocks: [blk("section", { children: [[blk("video")]] }), blk("form")] }] } as never;
  const path = pathOf(F, funnel, [act("view", 40), act("form", 10), act("join", 5), act("form", 7, "form", "")]);
  assert.deepEqual(path.map((s) => [s.key, s.people, s.share]), [["view", 40, 1], ["play", 0, 0], ["form", 10, 0.25], ["join", 5, 0.125]]);
  assert.deepEqual(pathOf(F, null, []).map((s) => s.key), ["view"]);
});

test("biggestDrop: the worst step, and nothing with too few visitors", () => {
  const rows = [act("view", 100), act("play", 80), act("form", 20), act("join", 15)];
  const drop = biggestDrop(pathOf(F, null, rows));
  assert.equal(drop?.from.key, "play");
  assert.equal(drop?.to.key, "form");
  assert.equal(drop?.lost, 0.75);
  assert.equal(biggestDrop(pathOf(F, null, [act("view", 19), act("play", 1)])), null);
  assert.equal(biggestDrop([]), null);
});

test("sourcesOf and pressesOf: added up, biggest first, this funnel only", () => {
  const row = (source: string, campaign: string, visitors: string, joined: string, funnel_id = F) => ({ funnel_id, source, campaign, visitors, joined });
  const lines = sourcesOf(F, [row("direct", "", "4", "0"), row("instagram", "bio", "3", "1"), row("instagram", "story", "6", "2"), row("tiktok", "", "99", "9", A)]);
  assert.deepEqual(lines.map((l) => [l.source, l.visitors, l.joined]), [["instagram", 9, 3], ["direct", 4, 0]]);
  assert.deepEqual(lines[0].campaigns.map((c) => c.name), ["story", "bio"]);
  assert.deepEqual(pressesOf(F, [act("click", 9), act("click", 2, "a", "Buy"), act("click", 5, "b", "Spotify"), act("click", 1, "c", "")]).map((p) => p.label), ["Spotify", "Buy"]);
});

test("daysOf: every day is there, in order, across a month end", () => {
  const days = daysOf(F, [{ funnel_id: F, day: "2026-03-01", visitors: "3" }], "7d", "2026-03-02");
  assert.deepEqual(days.map((d) => d.day), ["2026-02-24", "2026-02-25", "2026-02-26", "2026-02-27", "2026-02-28", "2026-03-01", "2026-03-02"]);
  assert.equal(days[5].visitors, 3);
  assert.equal(todayIn("Australia/Sydney", new Date("2026-03-01T14:00:00Z")), "2026-03-02");
  assert.equal(safeZone("Not/AZone"), "Australia/Sydney");
  assert.equal(safeZone("Europe/London"), "Europe/London");
});

test("taggedLink: reads back as the same source", () => {
  const url = taggedLink("https://artist.com/song", "qr", "sydney show");
  assert.equal(url, "https://artist.com/song?from=qr&campaign=sydney%20show");
  assert.deepEqual(from(new URL(url).search), { source: "qr", campaign: "sydney show" });
  assert.equal(taggedLink("https://artist.com/song", "", ""), "https://artist.com/song");
});

test("testOf: each version's people and joins, or presses when there's no form", () => {
  const block = (id: string, type: string, more: object = {}) => ({ id, type, props: { text: "One" }, style: {}, ...more });
  const funnel = (...blocks: object[]) => ({ steps: [{ id: S1, name: "Watch", slug: "watch", type: "page", blocks }] }) as unknown as Parameters<typeof testOf>[0];
  const heading = block("h", "heading", { test: { id: "t1", props: { text: "Two" } } });
  const now = Date.parse("2026-12-20T00:00:00Z");
  const row = (version: string, visitors: number, joined: number, pressed: number, test_id = "t1") => ({ test_id, version, visitors, joined, pressed, first_at: "2026-12-10T00:00:00Z" });
  const rows = [row("a", 500, 25, 90), row("b", 500, 75, 80), row("b", 999, 999, 999, "older")];
  const r = testOf(funnel(heading, block("f", "form")), rows, now)!;
  assert.deepEqual([r.goal, r.page, r.words, r.a, r.b, r.verdict.winner], ["join", "Watch", { a: "One", b: "Two" }, { visitors: 500, wins: 25 }, { visitors: 500, wins: 75 }, "b"]);
  const noForm = testOf(funnel(heading), rows, now)!;
  assert.deepEqual([noForm.goal, noForm.a.wins, noForm.b.wins, noForm.verdict.winner], ["press", 90, 80, null]);
  assert.equal(testOf(funnel(heading), [], now)!.verdict.early, true);
  assert.equal(testOf(funnel(block("h", "heading")), rows, now), null);
  assert.equal(testOf(null, rows, now), null);
});
