import { test } from "node:test";
import assert from "node:assert/strict";
import { findTest, holdScript, judge, settleTest, testWords, withVersion } from "../abtest.ts";
import { checkFunnel, pixelIdFrom } from "../checks.ts";
import type { Block, BlockType, Funnel, Props, Step, Unlock } from "../types.ts";

const style = { align: "left", spaceAbove: "s", spaceBelow: "s", width: "normal", textColour: "text", hideOnPhone: false, hideOnDesktop: false } as const;
const block = (id: string, type: BlockType, props: Props = {}, more: Partial<Block> = {}): Block => ({ id, type, props, style, ...more });
const page = (id: string, blocks: Block[]): Step => ({ id, name: id, slug: id, type: "page", blocks });
const funnel = (...steps: Step[]) => ({ id: "f", name: "F", slug: "f", theme: { shareImage: "https://x.test/a.jpg" }, steps }) as unknown as Funnel;
const after = (seconds: number, blockId: string): Unlock => ({ when: [{ kind: "listened", blockId, seconds }], whileLocked: "show_locked", lockedLabel: "" });

const fixes = (f: Funnel, now?: number) => checkFunnel(f, now).filter((i) => i.level === "fix");
const tips = (f: Funnel) => checkFunnel(f).filter((i) => i.level === "tip").map((i) => i.message);
const YT = "https://youtu.be/dQw4w9WgXcQ";
const joinForm = (props: Props = {}) => block("form", "form", { display: "inline", after: "message", ...props });

test("a finished funnel has nothing to fix and no tips", () => {
  const f = funnel(
    page("watch", [
      block("hero", "hero", { artist: "Jo", title: "Home", image: "https://x.test/a.jpg" }),
      block("v", "video", { url: YT }),
      block("r", "reward", { label: "Get it", action: "form", form: "form" }, { unlock: after(30, "v") }),
      joinForm({ display: "card", after: "step", afterStep: "in", gift: "https://x.test/song.zip" }),
    ]),
    page("in", [block("i", "inbox", { title: "You're in" })]),
  );
  assert.deepEqual(checkFunnel(f), []);
});

test("every kind of dead button is caught, and points at the button", () => {
  const bad: Props[] = [
    { action: "next" },
    { action: "step", step: "" },
    { action: "step", step: "gone" },
    { action: "step", step: "one" },
    { action: "url", url: "" },
    { action: "url", url: "example.com" },
    { action: "url", url: "javascript:alert(1)" },
    { action: "scroll", target: "gone" },
    { action: "form", form: "" },
    { action: "form", form: "b" },
  ];
  for (const props of bad) {
    const f = fixes(funnel(page("one", [block("b", "button", { label: "Go", ...props }), joinForm()])));
    assert.equal(f.length, 1, JSON.stringify(props));
    assert.equal(f[0].blockId, "b");
    assert.match(f[0].message, /"Go"/);
  }
});

test("working buttons pass: web, email and phone links, a block, a form", () => {
  const good: Props[] = [
    { action: "url", url: "https://example.com/a" },
    { action: "url", url: "mailto:me@example.com" },
    { action: "url", url: "tel:+61400123456" },
    { action: "scroll", target: "form" },
    { action: "form", form: "form" },
  ];
  for (const props of good) assert.deepEqual(fixes(funnel(page("one", [block("b", "button", props), joinForm()]))), [], JSON.stringify(props));
});

test("songs and videos: empty and wrong links", () => {
  const f = fixes(funnel(page("one", [block("a", "music", { embed: "" }), block("b", "video", { url: "https://open.spotify.com/track/abc" }), block("c", "music", { embed: "https://open.spotify.com/track/abc" })])));
  assert.deepEqual(f.map((i) => i.blockId), ["a", "b"]);
});

test("unlocks that can never open", () => {
  const locked = (unlock: Unlock) => fixes(funnel(page("one", [block("v", "video", { url: "" }), block("t", "text", { text: "Hi" }, { unlock })]))).filter((i) => i.blockId === "t");
  assert.equal(locked(after(30, "gone")).length, 1);
  assert.equal(locked(after(30, "v")).length, 1); // the video is empty
  assert.equal(locked({ ...after(1, ""), when: [{ kind: "joined" }] }).length, 1); // no form anywhere
  assert.equal(locked({ ...after(1, ""), when: [{ kind: "clicked", blockId: "" }] }).length, 1);
  assert.equal(locked({ ...after(1, ""), when: [{ kind: "countdown_ended", blockId: "v" }] }).length, 1);
  assert.equal(locked({ ...after(1, ""), when: [{ kind: "time_on_page", seconds: 5 }] }).length, 0);
});

test("a form on another page still counts for a 'joined' unlock", () => {
  const f = funnel(page("one", [joinForm({ after: "step", afterStep: "two" })]), page("two", [block("t", "text", { text: "Hi" }, { unlock: { ...after(1, ""), when: [{ kind: "joined" }] } })]));
  assert.deepEqual(fixes(f), []);
});

test("forms nobody can open, and gifts without a real link", () => {
  assert.equal(fixes(funnel(page("one", [joinForm({ display: "popup" })]))).length, 1);
  // A plain button can't open a form that lives in the Reward card.
  assert.equal(fixes(funnel(page("one", [joinForm({ display: "card" }), block("b", "button", { action: "form", form: "form" })]))).length, 1);
  assert.equal(fixes(funnel(page("one", [joinForm({ gift: "song.zip" })]))).length, 1);
  assert.equal(fixes(funnel(page("one", [joinForm({ after: "step", afterStep: "" })]))).length, 1);
});

test("a promise with nothing to give has to be fixed", () => {
  const promised = (p: Props) => fixes(funnel(page("one", [joinForm(p)]))).some((t) => /promised something/.test(t.message));
  assert.equal(promised({ buttonLabel: "Send it to me" }), true);
  assert.equal(promised({ buttonLabel: "Free Download", gift: "https://x.test/song.zip" }), false);
  assert.equal(promised({ buttonLabel: "Join the list" }), false);
});

test("no welcome email goes out until they say who it's from", () => {
  const told = (needsSender: { loginEmail: string; inboxDomain: null } | null, p: Props = {}) =>
    checkFunnel(funnel(page("one", [joinForm(p)])), undefined, { surveys: [], parties: [], needsSender }).filter((i) => i.does === "sender").length;
  const missing = { loginEmail: "sam@x.test", inboxDomain: null };
  assert.equal(told(missing), 1);
  assert.equal(told(null), 0);
  assert.equal(told(missing, { welcome: false }), 0);
});

test("Meta Pixel: the number or Meta's whole code, and a wrong one is caught", () => {
  assert.equal(pixelIdFrom(" 1234567890 "), "1234567890");
  assert.equal(pixelIdFrom("<script>!function(f,b){}(window);\nfbq('init', '1234567890');\nfbq('track', 'PageView');</script>"), "1234567890");
  const f = funnel(page("one", [joinForm({})]));
  const about = () => fixes(f).filter((i) => /Meta Pixel/.test(i.message)).length;
  assert.equal(about(), 0);
  f.theme.pixelId = "my pixel";
  assert.equal(about(), 1);
  f.theme.pixelId = "1234567890";
  assert.equal(about(), 0);
});

test("countdowns: no date, a past date, a future date", () => {
  const now = Date.parse("2026-12-24T00:00:00Z");
  const at = (date: string) => fixes(funnel(page("one", [block("c", "countdown", { mode: "fixed", date }), joinForm()])), now).length;
  assert.deepEqual([at(""), at("2026-12-20T10:00"), at("2027-01-20T10:00")], [1, 1, 0]);
});

test("example words, empty pages and blocks inside a section are found", () => {
  const f = fixes(funnel(page("one", [block("s", "section", {}, { children: [[block("h", "hero", { artist: "Your artist name", title: "Song title" })]] }), joinForm()]), page("two", [])));
  assert.deepEqual(f.map((i) => i.blockId ?? i.stepId), ["h", "h", "two"]);
});

test("blocks made of rows: empty ones, half-typed links, old shows, unanswered questions", () => {
  const now = Date.parse("2026-12-24T12:00:00Z");
  const one = (type: BlockType, props: Props) => checkFunnel(funnel(page("one", [block("b", type, props), joinForm()])), now).filter((i) => i.blockId === "b").map((i) => i.level);
  assert.deepEqual(one("links", { links: [{ url: "", label: "" }] }), ["fix"]);
  assert.deepEqual(one("links", { links: [{ url: "spotify", label: "" }] }), ["fix"]);
  assert.deepEqual(one("links", { links: [{ url: "https://open.spotify.com/x" }] }), []);
  assert.deepEqual(one("links", {}), ["fix"]); // damaged: no list at all
  assert.deepEqual(one("shows", { shows: [{ date: "", city: "", venue: "" }] }), ["fix"]);
  assert.deepEqual(one("shows", { shows: [{ date: "2026-01-02", city: "Sydney", status: "sold" }] }), ["tip"]);
  assert.deepEqual(one("shows", { shows: [{ date: "2027-01-02", city: "Sydney", status: "sale" }] }), ["tip"]);
  assert.deepEqual(one("shows", { shows: [{ date: "2027-01-02", city: "Sydney", status: "sale", link: "https://t.test/1" }] }), []);
  assert.deepEqual(one("quotes", { quotes: [{ text: " " }] }), ["fix"]);
  assert.deepEqual(one("faq", { questions: [{ q: "When?", a: "" }, { q: "Where?", a: "Here" }] }), ["tip"]);
});

test("the button bar is checked like a button, and can open a pop-up", () => {
  assert.equal(fixes(funnel(page("one", [block("b", "bar", { label: "Go", action: "form", form: "" }), joinForm()]))).length, 1);
  assert.deepEqual(fixes(funnel(page("one", [block("b", "bar", { label: "Go", action: "form", form: "form" }), joinForm({ display: "popup" })]))), []);
});

test("tips: no form, a page nothing leads to, no share picture, no unsubscribe line", () => {
  const f = funnel(page("one", [block("t", "text", { text: "Hi" })]), page("two", [block("t2", "text", { text: "Hi" })]));
  f.theme.shareImage = "";
  const t = tips(f);
  assert.equal(t.length, 3);
  assert.match(t.join(" "), /"two".*no email form.*picture/);
  assert.match(tips(funnel(page("one", [joinForm({ consentText: "Join my list for emails." })])))[0], /unsubscribe/);
});

// ---------- A/B tests (abtest.ts) ------------------------------------------------

const tested = (a: Props, b: Props, id = "t1") => funnel(page("watch", [block("top", "columns", {}, { children: [[block("h", "heading", a, { test: { id, props: b } })], []] }), joinForm()]));

test("each half of the fans gets one version, with nothing left of the other", () => {
  const f = tested({ text: "One" }, { text: "Two" });
  const [a, b] = [withVersion(f, "a"), withVersion(f, "b")].map((x) => JSON.stringify(x));
  assert.ok(a.includes("One") && !a.includes("Two") && b.includes("Two") && !b.includes("One"));
  assert.ok(!a.includes('"test"') && !b.includes('"test"'));
  const plain = funnel(page("watch", [joinForm()]));
  assert.equal(withVersion(plain, "b"), plain);
});

test("a test that changed starts its count again, the same test carries on", () => {
  const live = tested({ text: "One" }, { text: "Two" }, "old");
  const idOf = (f: Funnel) => findTest(f)?.block.test.id;
  assert.equal(idOf(settleTest(tested({ text: "One" }, { text: "Two" }, "x"), live)), "old");
  assert.notEqual(idOf(settleTest(tested({ text: "One" }, { text: "Three" }, "old"), live)), "old");
  assert.notEqual(idOf(settleTest(tested({ text: "New" }, { text: "Two" }, "old"), live)), "old");
  assert.ok(idOf(settleTest(live, null)));
});

test("both versions are checked before going live", () => {
  const same = fixes(tested({ text: "One" }, { text: "One" }));
  assert.equal(same.length, 1);
  assert.match(same[0].message, /same as version A/);
  const bad = fixes(tested({ text: "One" }, { text: "Your headline here" }));
  assert.deepEqual([bad.length, bad[0].version, bad[0].blockId], [1, "b", "h"]);
  assert.match(bad[0].message, /^Version B: /);
  assert.equal(fixes(tested({ text: "Your headline here" }, { text: "Two" }))[0].version, undefined);
});

test("a winner needs enough fans, a full week and a clear gap", () => {
  const side = (visitors: number, wins: number) => ({ visitors, wins });
  assert.equal(judge(side(1000, 80), side(1000, 140), 10).winner, "b");
  assert.equal(judge(side(1000, 140), side(1000, 80), 10).winner, "a");
  assert.deepEqual([judge(side(1000, 80), side(1000, 140), 3)].map((v) => [v.winner, v.early])[0], [null, true]);
  assert.equal(judge(side(60, 2), side(60, 20), 10).early, true);
  assert.deepEqual([judge(side(1000, 100), side(1000, 108), 10)].map((v) => [v.winner, v.early])[0], [null, false]);
  assert.equal(judge(side(0, 0), side(0, 0), 0).winner, null);
  assert.equal(judge(side(200, 200), side(200, 200), 10).winner, null);
});

test("two versions of the same page rarely get a false winner", () => {
  let seed = 7;
  const random = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
  let wrong = 0;
  for (let run = 0; run < 2000; run++) {
    const wins = () => Array.from({ length: 300 }, random).filter((r) => r < 0.1).length;
    if (judge({ visitors: 300, wins: wins() }, { visitors: 300, wins: wins() }, 10).winner) wrong++;
  }
  assert.ok(wrong / 2000 < 0.02, `${wrong} of 2000`);
});

test("the script in the page can't be broken out of by a test's id", () => {
  const s = holdScript('x"</script><script>alert(1)//', "a");
  assert.ok(!s.includes("</script>") && s.includes('=="b"'));
  assert.doesNotThrow(() => new Function(s));
});

test("the words that tell the versions apart", () => {
  const words = (a: Props, b: Props) => testWords(block("h", "hero", a, { test: { id: "t", props: b } }));
  assert.deepEqual(words({ title: "**One**", artist: "Jo" }, { title: "Two", artist: "Jo" }), { a: "One", b: "Two" });
  assert.deepEqual(words({ image: "https://x.test/1.jpg" }, { image: "https://x.test/2.jpg" }), { a: "", b: "" });
});
