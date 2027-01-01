import assert from "node:assert/strict";
import { test } from "node:test";
import { copyBlocks, flowOf, unreached } from "../flow.ts";
import type { Block, Funnel, Step } from "../types.ts";

const style = {} as Block["style"];
const block = (id: string, type: Block["type"], props: Block["props"] = {}, more: Partial<Block> = {}): Block => ({ id, type, props, style, ...more });
const page = (id: string, blocks: Block[]): Step => ({ id, name: id, slug: id, type: "page", blocks });
const funnel = (...steps: Step[]): Funnel => ({ id: "f", name: "f", slug: "f", theme: {} as Funnel["theme"], steps });

test("buttons, forms, surveys and countdowns lead to pages", () => {
  const f = funnel(
    page("one", [
      block("next", "button", { action: "next" }),
      block("jump", "button", { action: "step", step: "three" }),
      block("form", "form", { display: "inline", after: "step", afterStep: "two" }),
      block("ask", "survey", { after: "three" }),
      block("clock", "countdown", { atZero: "step", step: "two" }),
    ]),
    page("two", []),
    page("three", []),
  );
  assert.deepEqual(
    flowOf(f).map((l) => [l.blockId, l.to, l.how]),
    [["next", "two", "press"], ["jump", "three", "press"], ["form", "two", "join"], ["ask", "three", "answer"], ["clock", "two", "wait"]],
  );
  assert.deepEqual(unreached(f), []);
});

test("a pop-up form's line starts at the button that opens it, even inside a section", () => {
  const f = funnel(
    page("one", [block("sec", "section", {}, { children: [[block("open", "button", { action: "form", form: "pop" })]] }), block("pop", "form", { display: "popup", after: "step", afterStep: "two" })]),
    page("two", []),
  );
  assert.deepEqual(flowOf(f), [{ from: "one", blockId: "open", to: "two", how: "join" }]);
});

test("links to nowhere, to the same page, or past the end are left out", () => {
  const f = funnel(page("one", [block("a", "button", { action: "step", step: "gone" }), block("b", "button", { action: "step", step: "one" })]), page("two", [block("c", "button", { action: "next" })]));
  assert.deepEqual(flowOf(f), []);
  assert.deepEqual(unreached(f).map((s) => s.id), ["two"]);
});

test("a copied page points at its own blocks, and drops a running A/B test", () => {
  const copy = copyBlocks([
    block("song", "music", {}, { test: { id: "t", props: {} } }),
    block("sec", "section", {}, { children: [[block("btn", "button", { action: "form", form: "join" }, { unlock: { when: [{ kind: "listened", blockId: "song", seconds: 30 }], whileLocked: "hide", lockedLabel: "" } })]] }),
    block("join", "form"),
  ]);
  const btn = copy[1].children![0][0];
  assert.notEqual(copy[0].id, "song");
  assert.equal(btn.props.form, copy[2].id);
  assert.equal((btn.unlock!.when[0] as { blockId: string }).blockId, copy[0].id);
  assert.equal(copy[0].test, undefined);
});
