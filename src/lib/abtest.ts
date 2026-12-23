// A/B testing: one block, two versions, half the fans see each. Pure.
// The second version lives on the block itself (block.test), so it's saved,
// published and versioned with the page. One test at a time in a funnel, so
// it's always clear what made the difference.
import { allBlocks, mapBlocks, newId } from "./tree.ts";
import { text } from "./versions.ts";
import type { Block, BlockType, Funnel, Step } from "./types";

export type VersionKey = "a" | "b";
type Tested = Block & { test: NonNullable<Block["test"]> };

// Blocks where a different version can change what fans do.
export const TESTABLE = new Set<BlockType>(["hero", "heading", "text", "image", "video", "music", "button", "form", "reward", "offer", "bar", "quotes"]);

export function findTest(funnel: Pick<Funnel, "steps">): { step: Step; block: Tested } | null {
  for (const step of funnel.steps) {
    for (const block of allBlocks(step.blocks)) if (block.test) return { step, block: block as Tested };
  }
  return null;
}

// The funnel as one half of the fans see it, with nothing left of the test.
export function withVersion(funnel: Funnel, version: VersionKey): Funnel {
  if (!findTest(funnel)) return funnel;
  const pick = (b: Block): Block => {
    const { test, ...rest } = b;
    const props = test && version === "b" ? test.props : b.props;
    return { ...rest, props, ...(b.children && { children: b.children.map((l) => l.map(pick)) }) };
  };
  return { ...funnel, steps: funnel.steps.map((s) => ({ ...s, blocks: s.blocks.map(pick) })) };
}

// Just before publishing. Results are kept under the test's id, so a test whose
// versions have changed gets a new one: its numbers start again and never mix
// two different pages. The same test published again carries on.
export function settleTest(draft: Funnel, live: Funnel | null): Funnel {
  const now = findTest(draft)?.block;
  if (!now) return draft;
  const was = live && findTest(live)?.block;
  const same = was && was.id === now.id && text([was.props, was.test.props]) === text([now.props, now.test.props]);
  const test = { ...now.test, id: same ? was.test.id : newId() };
  return { ...draft, steps: draft.steps.map((s) => ({ ...s, blocks: mapBlocks(s.blocks, now.id, (b) => ({ ...b, test })) })) };
}

// ---------- keeping a fan on their version -----------------------------------------

const keyOf = (testId: string) => `fb:test:${testId}`;

export function keptVersion(testId: string): VersionKey | null {
  try {
    const v = localStorage.getItem(keyOf(testId));
    return v === "a" || v === "b" ? v : null;
  } catch {
    return null;
  }
}

export function keepVersion(testId: string, version: VersionKey) {
  try {
    localStorage.setItem(keyOf(testId), version);
  } catch {
    // Storage blocked: they may see the other version next time.
  }
}

// Runs in the page's HTML, before anything shows. If this device is on the other
// version, the page stays blank (its background shows) until React swaps it in,
// so nobody sees the wrong one first. It never waits longer than 4 seconds.
export function holdScript(testId: string, picked: VersionKey): string {
  const other = picked === "a" ? "b" : "a";
  const key = JSON.stringify(keyOf(testId)).replace(/</g, "\\u003c");
  return `try{if(localStorage.getItem(${key})==="${other}"){var s=document.createElement("style");s.id="fb-hold";s.textContent=".fb-fade{visibility:hidden!important;animation:none!important}";document.head.appendChild(s);setTimeout(function(){s.remove()},4000)}}catch(e){}`;
}

export const showPage = () => document.getElementById("fb-hold")?.remove();

export const pickVersion = (): VersionKey => (Math.random() < 0.5 ? "a" : "b");

const plain = (v: unknown) => (typeof v === "string" ? v.replace(/[*_#]/g, "").trim() : "");

// The words that tell the two versions apart, or "" for each if it isn't words
// (a different photo, say).
export function testWords(block: Block): { a: string; b: string } {
  const other = block.test?.props ?? {};
  for (const key of ["title", "heading", "text", "label", "buttonLabel", ...Object.keys(other)]) {
    const [a, b] = [plain(block.props[key]), plain(other[key])];
    if (a && b && a !== b && ![a, b].some((v) => /^(https?:|\/)/.test(v))) return { a, b };
  }
  return { a: "", b: "" };
}

// ---------- the result ------------------------------------------------------------

export type Side = { visitors: number; wins: number };
export type Verdict = { winner: VersionKey | null; early: boolean; rateA: number; rateB: number };

// Before this many fans on each side, and a full week (weekends differ from
// weekdays), the lead swings about too much to mean anything.
export const MIN_VISITORS = 100;
export const MIN_WINS = 10;
export const MIN_DAYS = 7;
// 99% sure, not the usual 95%: artists look every day, and each look is another
// chance to be fooled by luck.
const SURE = 2.576;

export function judge(a: Side, b: Side, days: number): Verdict {
  const rate = (s: Side) => (s.visitors > 0 ? Math.min(1, s.wins / s.visitors) : 0);
  const [rateA, rateB] = [rate(a), rate(b)];
  const early = Math.min(a.visitors, b.visitors) < MIN_VISITORS || a.wins + b.wins < MIN_WINS || days < MIN_DAYS;
  const pooled = (a.wins + b.wins) / Math.max(1, a.visitors + b.visitors);
  const spread = Math.sqrt(pooled * (1 - pooled) * (1 / Math.max(1, a.visitors) + 1 / Math.max(1, b.visitors)));
  const z = spread > 0 ? (rateB - rateA) / spread : 0;
  return { winner: early || Math.abs(z) < SURE ? null : z > 0 ? "b" : "a", early, rateA, rateB };
}
