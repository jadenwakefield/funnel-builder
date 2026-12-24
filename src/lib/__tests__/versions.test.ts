// Run: npm run test:checks
import { test } from "node:test";
import assert from "node:assert/strict";
import type { Block, Funnel } from "@/lib/types";
import { describeChanges } from "../versions.ts";

const blk = (id: string, type: string, props: object = {}, children?: Block[][]) => ({ id, type, props, style: { align: "left" }, ...(children && { children }) }) as unknown as Block;
const doc = (blocks: Block[], more: object = {}) =>
  ({ id: "f", name: "Song", slug: "song", theme: { accent: "#fff" }, steps: [{ id: "s1", name: "Watch", slug: "watch", type: "page", blocks }], ...more }) as unknown as Funnel;
const NAMES: Record<string, string> = { hero: "Hero", links: "Links", form: "Email form", text: "Text", columns: "Columns" };
const diff = (a: Funnel, b: Funnel) => describeChanges(a, b, (t) => NAMES[t] ?? t);

const base = doc([blk("a", "hero", { title: "One", image: "x" }), blk("b", "links"), blk("c", "columns", {}, [[blk("d", "text", { text: "hi" })], []])]);

test("nothing changed: key order and empty settings don't count", () => {
  const same = doc([blk("a", "hero", { image: "x", title: "One", extra: undefined }), blk("b", "links"), blk("c", "columns", {}, [[blk("d", "text", { text: "hi" })], []])]);
  (same.steps[0].blocks[0] as { unlock?: unknown }).unlock = undefined;
  assert.deepEqual(diff(base, same), []);
  assert.deepEqual(diff(base, JSON.parse(JSON.stringify(base))), []);
});

test("added, removed and changed blocks, also inside columns", () => {
  const after = doc([blk("a", "hero", { title: "Two", image: "x" }), blk("c", "columns", {}, [[blk("d", "text", { text: "yo" })], [blk("e", "form")]])]);
  assert.deepEqual(diff(base, after), ["Added Email form", "Removed Links", "Changed Hero and Text"]);
});

test("moving a block says so, and only that", () => {
  const [a, b, c] = base.steps[0].blocks;
  assert.deepEqual(diff(base, doc([b, a, c])), ["Moved things around"]);
});

test("pages: added, removed, renamed, without listing their blocks", () => {
  const two = doc(base.steps[0].blocks, { steps: [...base.steps, { id: "s2", name: "Thanks", slug: "thanks", type: "page", blocks: [blk("z", "text")] }] });
  assert.deepEqual(diff(base, two), ['Added the "Thanks" page']);
  assert.deepEqual(diff(two, base), ['Removed the "Thanks" page']);
  assert.deepEqual(diff(base, doc([], { steps: [{ ...base.steps[0], name: "Start" }] })), ["Renamed a page"]);
});

test("an A/B test: started, changed, ended", () => {
  const withTest = (id: string, title: string) => doc([{ ...blk("a", "hero", { title: "One", image: "x" }), test: { id, props: { title } } } as Block, ...base.steps[0].blocks.slice(1)]);
  assert.deepEqual(diff(base, withTest("t", "Two")), ["Started an A/B test on Hero"]);
  assert.deepEqual(diff(withTest("t", "Two"), base), ["Ended the A/B test on Hero"]);
  assert.deepEqual(diff(withTest("t", "Two"), withTest("t", "Three")), ["Changed Hero"]);
  assert.deepEqual(diff(withTest("t", "Two"), withTest("other", "Two")), []);
});

test("look, name and long lists", () => {
  assert.deepEqual(diff(base, { ...base, name: "New", theme: { ...base.theme, accent: "#000" } }), ["Changed the look, share or ad settings", "Renamed the funnel"]);
  assert.deepEqual(diff(doc([]), doc([blk("1", "hero"), blk("2", "links"), blk("3", "form"), blk("4", "text"), blk("5", "text")])), ["Added Hero, Links and 2 more"]);
});
