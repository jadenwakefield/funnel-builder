import { test } from "node:test";
import assert from "node:assert/strict";
import { buildStarter, fillStarter, STARTERS, type StarterDetails, type StarterKind } from "../../editor/starters.ts";
import { checkFunnel } from "../checks.ts";
import { addressProblem } from "../site.ts";
import { slugify } from "../slug.ts";
import type { Block, BlockType } from "../types.ts";

let n = 0;
const newBlock = (type: BlockType): Block => ({
  id: `b${++n}`,
  type,
  props: {},
  style: { align: "left", spaceAbove: "m", spaceBelow: "m", width: "normal", textColour: "text", hideOnPhone: false, hideOnDesktop: false },
});
const now = Date.parse("2026-12-24T00:00:00Z");
const LINK: Partial<Record<StarterKind, string>> = {
  video: "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
  song: "https://open.spotify.com/track/4uLU6hMCjMI75M1A2tKUQC",
  feedback: "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
  links: "https://open.spotify.com/artist/4uLU6hMCjMI75M1A2tKUQC",
  merch: "https://shop.example.com/tee",
};
const make = (kind: StarterKind, d: StarterDetails) => fillStarter(buildStarter(kind, newBlock), d);
const full = (kind: StarterKind) => make(kind, { artist: "Sam Lee", title: "Long Way Home", link: LINK[kind], date: "2027-03-01T00:00:00.000Z", price: "From $500", gift: "https://example.com/song.zip" });

test("with the details filled in, only what the artist must add is left to fix", () => {
  const left = Object.fromEntries(STARTERS.map((s) => [s.kind, checkFunnel(full(s.kind), now).filter((i) => i.level === "fix").map((i) => i.message)]));
  assert.deepEqual(left, {
    video: [],
    circle: [],
    song: [],
    feedback: ['"Ask for a custom song" on "A custom song" does nothing yet. Add its link.', '"Buy the merch" on "Official Long Way Home merch" does nothing yet. Add its link.'],
    // Only the artist can tell these. Each one stops it going live until it's filled in.
    backstage: [
      "Fill in the gap: {Where are you from, and how did music start for you?}",
      "Fill in the gap: {Your first song}",
      "There's no song yet. Paste its link.",
      "Fill in the gap: {What was going on when you wrote it?}",
      "Fill in the gap: {Your second song}",
      "There's no song yet. Paste its link.",
      "Fill in the gap: {Tell its story the way you'd tell a friend}",
      "Fill in the gap: {Your third song}",
      "There's no song yet. Paste its link.",
      "Fill in the gap: {Which line means the most to you, and why?}",
      "Fill in the gap: {One thing they can buy, book or come to, and why you made it}",
      'The "Have a look" button needs a full link, like https://example.com.',
    ],
    party: [],
    soon: [],
    links: [],
    tour: ["There are no shows yet."],
    merch: ["There are no questions with answers yet."],
    list: [],
    customsong: [],
    privateshow: [],
    blank: [],
  });
});

test("every page is reached, and every starter but blank collects fans and says how to leave", () => {
  for (const s of STARTERS.filter((x) => x.kind !== "blank")) {
    const said = checkFunnel(full(s.kind), now).map((i) => i.message).join("\n");
    assert.doesNotMatch(said, /Nothing leads to|no email form|unsubscribe/, s.kind);
  }
});

test("no gaps are left in the words, filled or not", () => {
  for (const s of STARTERS) {
    for (const f of [full(s.kind), make(s.kind, {})]) assert.doesNotMatch(JSON.stringify(f), /\{(artist|title|link|date|photo|gift|from)\}/, s.kind);
  }
});

test("left empty, the example words are pointed out before going live", () => {
  const said = checkFunnel(make("video", {}), now).map((i) => i.message).join("\n");
  assert.match(said, /Your artist name/);
  assert.match(said, /Your title/);
  assert.match(JSON.stringify(make("video", {})), /get emails from us\./);
});

test("what the artist types is kept exactly, even if it looks like a gap", () => {
  const hero = make("video", { artist: "{title}", title: "$& \"Home\"" }).steps[0].blocks[0];
  assert.equal(hero.props.artist, "{title}");
  assert.equal(hero.props.title, "$& \"Home\"");
});

test("web addresses come from the title and are always allowed", () => {
  assert.equal(full("video").slug, "long-way-home");
  assert.equal(make("links", { artist: "Sam Lee" }).slug, "sam-lee");
  assert.equal(make("circle", { artist: "Sam Lee" }).slug, "inner-circle");
  assert.equal(make("list", { title: "List" }).slug, "list-join-the-list"); // "list" is the site's own page
  for (const title of ["X", "Unlock", "!!!", "日本", "a".repeat(100), `${"a".repeat(59)} b`]) {
    for (const s of STARTERS) assert.equal(addressProblem(make(s.kind, { title }).slug), null, `${s.kind}: ${title}`);
  }
  assert.equal(slugify("Café Don't Stop"), "cafe-dont-stop");
});

test("the inner circle asks for a mobile with its country, and never about music until it's switched on", () => {
  const f = make("circle", { artist: "Sam Lee" });
  const form = f.steps[0].blocks.find((b) => b.type === "form")!.props;
  assert.equal(f.steps[0].blocks[0].props.title, "Join Sam Lee's Inner Circle");
  assert.ok(form.askName && form.askPhone && form.phoneCountry && !form.askMusic);
  assert.match(String(form.welcomeBody), /^Hi \{name\},[^]*Sam Lee$/);
  assert.doesNotMatch(JSON.stringify(f), /jaden/i);
});
