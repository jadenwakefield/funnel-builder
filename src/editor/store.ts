// Editor state: the funnel being edited, what's selected, and undo/redo.
// Loading and saving live in the editor page and server actions (Supabase);
// this file is pure state.

import { DEFAULT_STYLE, newBlock, REGISTRY } from "@/blocks/registry";
import { findTest, type VersionKey } from "@/lib/abtest";
import { copyBlocks } from "@/lib/flow";
import { slugify } from "@/lib/slug";
import { buildStarter, fillStarter } from "./starters";
import type { Block, BlockStyle, BlockType, Funnel, Props, Step, Theme, Unlock } from "@/lib/types";
import {
  canContain,
  cloneWithNewIds,
  findBlock,
  getList,
  insertAt,
  locate,
  mapBlocks,
  moveBlock,
  newId,
  newStepId,
  parentType,
  removeBlock,
  ROOT,
  type Location,
} from "@/lib/tree";

export type EditorState = {
  funnel: Funnel;
  stepId: string;
  selectedId: string | null;
  version: VersionKey; // which version of the A/B test is on screen
  past: Funnel[];
  future: Funnel[];
  lastKey: string | null;
  lastAt: number;
};

export type Action =
  | { type: "selectStep"; stepId: string }
  // stepId: the page it's on, when that isn't the one being worked on.
  | { type: "select"; id: string | null; stepId?: string }
  | { type: "addBlock"; blockType: BlockType; at?: Location; stepId?: string }
  | { type: "updateProps"; id: string; patch: Props }
  | { type: "updateStyle"; id: string; patch: Partial<BlockStyle> }
  | { type: "startTest"; id: string }
  | { type: "endTest"; id: string; keep: VersionKey }
  | { type: "showVersion"; version: VersionKey }
  | { type: "setUnlock"; id: string; unlock: Unlock | undefined }
  | { type: "move"; id: string; to: Location; stepId?: string; toStep?: string }
  | { type: "nudge"; id: string; dir: -1 | 1 }
  | { type: "duplicate"; id: string }
  | { type: "remove"; id: string }
  | { type: "addStep"; after?: string }
  | { type: "duplicateStep"; stepId: string }
  | { type: "updateStep"; stepId: string; patch: Partial<Pick<Step, "name" | "slug">> }
  | { type: "removeStep"; stepId: string }
  | { type: "moveStep"; stepId: string; dir: -1 | 1 }
  | { type: "orderSteps"; ids: string[] }
  | { type: "updateFunnel"; patch: Partial<Pick<Funnel, "name" | "slug">> }
  | { type: "updateTheme"; patch: Partial<Theme> }
  | { type: "undo" }
  | { type: "redo" }
  | { type: "replace"; funnel: Funnel };

function uniqueSlug(base: string, taken: string[]) {
  let slug = base;
  for (let i = 2; taken.includes(slug); i++) slug = `${base}-${i}`;
  return slug;
}

export function initState(funnel: Funnel): EditorState {
  return { funnel, stepId: funnel.steps[0].id, selectedId: null, version: "a", past: [], future: [], lastKey: null, lastAt: 0 };
}

const currentStep = (s: EditorState) => s.funnel.steps.find((st) => st.id === s.stepId) ?? s.funnel.steps[0];

function withBlocks(s: EditorState, fn: (blocks: Block[]) => Block[]): Funnel {
  return {
    ...s.funnel,
    steps: s.funnel.steps.map((st) => (st.id === s.stepId ? { ...st, blocks: fn(st.blocks) } : st)),
  };
}

// Typing in a field makes many changes; group them into one undo step.
function commit(s: EditorState, funnel: Funnel, key: string | null = null, extra: Partial<EditorState> = {}): EditorState {
  const now = Date.now();
  const coalesce = key !== null && key === s.lastKey && now - s.lastAt < 1000;
  return {
    ...s,
    ...extra,
    funnel,
    past: coalesce ? s.past : [...s.past.slice(-99), s.funnel],
    future: [],
    lastKey: key,
    lastAt: now,
  };
}

// Columns going from 3 to 2: the third column's blocks join the second.
function resizeLists(block: Block, count: number): Block {
  const lists = [...(block.children ?? [])];
  while (lists.length < count) lists.push([]);
  while (lists.length > count) {
    const extra = lists.pop()!;
    lists[lists.length - 1] = [...lists[lists.length - 1], ...extra];
  }
  return { ...block, children: lists };
}

export function reducer(state: EditorState, a: Action): EditorState {
  // All the pages are on screen at once, so an action can be for another one.
  const elsewhere = (a.type === "select" || a.type === "addBlock" || a.type === "move") && a.stepId && a.stepId !== state.stepId && state.funnel.steps.some((st) => st.id === a.stepId);
  const s = elsewhere ? { ...state, stepId: a.stepId!, selectedId: null } : state;
  const step = currentStep(s);
  switch (a.type) {
    case "selectStep":
      return { ...s, stepId: a.stepId, selectedId: null };
    case "select":
      return { ...s, selectedId: a.id };

    case "addBlock": {
      const block = newBlock(a.blockType);
      let at = a.at;
      if (!at && s.selectedId) {
        const loc = locate(step.blocks, s.selectedId);
        if (loc) at = { ...loc, index: loc.index + 1 };
      }
      at ??= { ...ROOT, index: step.blocks.length };
      if (!canContain(parentType(step.blocks, at), block.type)) at = { ...ROOT, index: step.blocks.length };
      const target = at;
      return commit(s, withBlocks(s, (b) => insertAt(b, target, block)), null, { selectedId: block.id });
    }

    case "updateProps": {
      const def = REGISTRY[findBlock(step.blocks, a.id)?.type ?? "text"];
      return commit(
        s,
        withBlocks(s, (blocks) =>
          mapBlocks(blocks, a.id, (b) => {
            // The gift is sent by the database, which knows one per form, so both versions share it.
            if (b.test && (s.version === "b" || "gift" in a.patch)) {
              const props = s.version === "a" || "gift" in a.patch ? { ...b.props, ...a.patch } : b.props;
              return { ...b, props, test: { ...b.test, props: { ...b.test.props, ...a.patch } } };
            }
            const next = { ...b, props: { ...b.props, ...a.patch } };
            return def?.lists ? resizeLists(next, def.lists(next.props)) : next;
          }),
        ),
        `props:${s.version}:${a.id}:${Object.keys(a.patch).join(",")}`,
      );
    }
    case "updateStyle":
      return commit(
        s,
        withBlocks(s, (blocks) => mapBlocks(blocks, a.id, (b) => ({ ...b, style: { ...DEFAULT_STYLE, ...b.style, ...a.patch } }))),
        `style:${a.id}:${Object.keys(a.patch).join(",")}`,
      );
    // The second version starts as a copy, and is the one the artist now edits.
    case "startTest": {
      if (findTest(s.funnel)) return s;
      const start = (b: Block) => ({ ...b, test: { id: newId(), props: structuredClone(b.props) } });
      return commit(s, withBlocks(s, (blocks) => mapBlocks(blocks, a.id, start)), null, { version: "b" });
    }
    case "endTest": {
      const end = ({ test, ...b }: Block): Block => (test && a.keep === "b" ? { ...b, props: test.props } : b);
      return commit(s, withBlocks(s, (blocks) => mapBlocks(blocks, a.id, end)), null, { version: "a" });
    }
    case "showVersion":
      return { ...s, version: a.version };
    case "setUnlock":
      return commit(
        s,
        withBlocks(s, (blocks) => mapBlocks(blocks, a.id, (b) => ({ ...b, unlock: a.unlock }))),
        `unlock:${a.id}`,
      );

    case "move": {
      const target = a.toStep && a.toStep !== s.stepId ? s.funnel.steps.find((st) => st.id === a.toStep) : undefined;
      if (!target) {
        const blocks = moveBlock(step.blocks, a.id, a.to);
        return blocks === step.blocks ? s : commit(s, withBlocks(s, () => blocks), null, { selectedId: a.id });
      }
      const block = findBlock(step.blocks, a.id);
      if (!block || !canContain(parentType(target.blocks, a.to), block.type)) return s;
      const steps = s.funnel.steps.map((st) => (st === step ? { ...st, blocks: removeBlock(st.blocks, a.id) } : st === target ? { ...st, blocks: insertAt(st.blocks, a.to, block) } : st));
      return commit(s, { ...s.funnel, steps }, null, { stepId: target.id, selectedId: a.id });
    }
    case "nudge": {
      const loc = locate(step.blocks, a.id);
      if (!loc) return s;
      const len = getList(step.blocks, loc).length;
      const index = loc.index + a.dir;
      if (index < 0 || index >= len) return s;
      // moveBlock removes first, then inserts; moving down needs one more.
      return commit(s, withBlocks(s, (b) => moveBlock(b, a.id, { ...loc, index: a.dir === 1 ? index + 1 : index })));
    }
    case "duplicate": {
      const loc = locate(step.blocks, a.id);
      const block = findBlock(step.blocks, a.id);
      if (!loc || !block) return s;
      const copy = cloneWithNewIds(block);
      return commit(s, withBlocks(s, (b) => insertAt(b, { ...loc, index: loc.index + 1 }, copy)), null, { selectedId: copy.id });
    }
    case "remove":
      return commit(s, withBlocks(s, (b) => removeBlock(b, a.id)), null, { selectedId: null });

    case "addStep": {
      const slug = uniqueSlug("new-page", s.funnel.steps.map((st) => st.slug));
      const newStep: Step = { id: newStepId(), name: "New page", slug, type: "page", blocks: [newBlock("heading")] };
      const steps = [...s.funnel.steps];
      const after = steps.findIndex((st) => st.id === a.after);
      steps.splice(after < 0 ? steps.length : after + 1, 0, newStep);
      return commit(s, { ...s.funnel, steps }, null, { stepId: newStep.id, selectedId: null });
    }
    case "duplicateStep": {
      const i = s.funnel.steps.findIndex((st) => st.id === a.stepId);
      const from = s.funnel.steps[i];
      if (!from) return s;
      const copy: Step = { ...from, id: newStepId(), name: `${from.name} (copy)`.slice(0, 120), slug: uniqueSlug(`${from.slug.slice(0, 50)}-copy`, s.funnel.steps.map((st) => st.slug)), blocks: copyBlocks(from.blocks) };
      return commit(s, { ...s.funnel, steps: s.funnel.steps.toSpliced(i + 1, 0, copy) }, null, { stepId: copy.id, selectedId: null });
    }
    case "updateStep": {
      const patch = { ...a.patch };
      if (patch.slug !== undefined) {
        const others = s.funnel.steps.filter((st) => st.id !== a.stepId).map((st) => st.slug);
        patch.slug = uniqueSlug(slugify(patch.slug), others);
      }
      return commit(
        s,
        { ...s.funnel, steps: s.funnel.steps.map((st) => (st.id === a.stepId ? { ...st, ...patch } : st)) },
        `step:${a.stepId}:${Object.keys(patch).join(",")}`,
      );
    }
    case "removeStep": {
      if (s.funnel.steps.length <= 1) return s;
      const steps = s.funnel.steps.filter((st) => st.id !== a.stepId);
      return commit(s, { ...s.funnel, steps }, null, {
        stepId: s.stepId === a.stepId ? steps[0].id : s.stepId,
        selectedId: null,
      });
    }
    case "moveStep": {
      const steps = [...s.funnel.steps];
      const i = steps.findIndex((st) => st.id === a.stepId);
      const j = i + a.dir;
      if (i < 0 || j < 0 || j >= steps.length) return s;
      [steps[i], steps[j]] = [steps[j], steps[i]];
      return commit(s, { ...s.funnel, steps });
    }
    case "orderSteps": {
      const steps = a.ids.flatMap((id) => s.funnel.steps.find((st) => st.id === id) ?? []);
      return steps.length === s.funnel.steps.length ? commit(s, { ...s.funnel, steps }) : s;
    }
    case "updateFunnel": {
      const patch = { ...a.patch };
      if (patch.slug !== undefined) patch.slug = slugify(patch.slug);
      return commit(s, { ...s.funnel, ...patch }, `funnel:${Object.keys(patch).join(",")}`);
    }
    case "updateTheme":
      return commit(s, { ...s.funnel, theme: { ...s.funnel.theme, ...a.patch } }, `theme:${Object.keys(a.patch).join(",")}`);

    case "undo": {
      if (!s.past.length) return s;
      const prev = s.past[s.past.length - 1];
      return fixSelection({ ...s, funnel: prev, past: s.past.slice(0, -1), future: [s.funnel, ...s.future], lastKey: null });
    }
    case "redo": {
      if (!s.future.length) return s;
      const [next, ...rest] = s.future;
      return fixSelection({ ...s, funnel: next, past: [...s.past, s.funnel], future: rest, lastKey: null });
    }
    case "replace":
      return commit(s, a.funnel, null, { stepId: (a.funnel.steps.find((st) => st.id === s.stepId) ?? a.funnel.steps[0]).id, selectedId: null });
  }
}

// After undo/redo the selected block or step may no longer exist.
function fixSelection(s: EditorState): EditorState {
  const step = s.funnel.steps.find((st) => st.id === s.stepId) ?? s.funnel.steps[0];
  const selectedId = s.selectedId && findBlock(step.blocks, s.selectedId) ? s.selectedId : null;
  return { ...s, stepId: step.id, selectedId };
}

// ---------- starter funnel -------------------------------------------------

// "Start again" in the editor. New funnels pick a starter at /new.
export const starterFunnel = (): Funnel => fillStarter(buildStarter("song", newBlock), {});
