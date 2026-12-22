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
  });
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
