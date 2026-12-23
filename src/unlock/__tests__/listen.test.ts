import { test } from "node:test";
import assert from "node:assert/strict";
import { ListenTracker } from "../listen.ts";

test("counts only time actually played", () => {
  const t = new ListenTracker(30);
  for (let s = 0; s <= 10; s += 0.25) t.update(s);
  assert.ok(Math.abs(t.listened - 10) < 0.01);
  assert.equal(t.done, false);
});

test("skipping ahead doesn't count", () => {
  const t = new ListenTracker(30);
  t.update(0);
  t.update(1);
  t.update(29); // seek
  t.update(29.25);
  assert.ok(t.listened < 1.5);
  assert.equal(t.done, false);
});

test("unlocks after the required seconds", () => {
  const t = new ListenTracker(30);
  for (let s = 0; s <= 30.1; s += 0.25) t.update(s);
  assert.equal(t.done, true);
});

test("a snippet shorter than required unlocks when it ends", () => {
  const t = new ListenTracker(30);
  for (let s = 0; s <= 20; s += 0.25) t.update(s);
  t.ended(20);
  assert.equal(t.done, true);
});

test("pressing ended after skipping to the end doesn't unlock", () => {
  const t = new ListenTracker(30);
  t.update(0);
  t.update(19.9); // seek to the end
  t.ended(20);
  assert.equal(t.done, false);
});

test("replays add up", () => {
  const t = new ListenTracker(30);
  for (let s = 0; s <= 20; s += 0.25) t.update(s);
  t.update(0); // replay from the start (backwards jump, not counted)
  for (let s = 0; s <= 11; s += 0.25) t.update(s);
  assert.equal(t.done, true);
});
