import { test } from "node:test";
import assert from "node:assert/strict";
import { checkFunnel } from "../checks.ts";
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
      joinForm({ display: "card", after: "step", afterStep: "in" }),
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
