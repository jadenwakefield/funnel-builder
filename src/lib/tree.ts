// Helpers for the block tree. A "list" is a place blocks live:
//   { parentId: null }                 → the step's top-level list
//   { parentId: "abc", col: 0 }        → column 0 of Columns block "abc" (or a Section's only list)
// All helpers return new arrays; nothing is mutated.

import type { Block, BlockType } from "./types";

export type ListRef = { parentId: string | null; col: number };
export type Location = ListRef & { index: number };

export const ROOT: ListRef = { parentId: null, col: 0 };

export function listKey(ref: ListRef) {
  return `list:${ref.parentId ?? "root"}:${ref.col}`;
}

export function parseListKey(key: string): ListRef | null {
  const m = /^list:(.+):(\d+)$/.exec(key);
  if (!m) return null;
  return { parentId: m[1] === "root" ? null : m[1], col: Number(m[2]) };
}

// Block ids: short, only need to be unique within a funnel.
export function newId() {
  return Math.random().toString(36).slice(2, 10);
}

// Step ids are database ids (funnel_steps.id), so they're UUIDs.
export function newStepId() {
  return crypto.randomUUID();
}

// Nesting rule (SPEC section 2): Section can hold Columns; nothing else nests.
export function canContain(parent: BlockType | null, child: BlockType) {
  if (parent === null) return true;
  if (parent === "section") return child !== "section";
  if (parent === "columns") return child !== "section" && child !== "columns";
  return false;
}

export function findBlock(blocks: Block[], id: string): Block | null {
  for (const b of blocks) {
    if (b.id === id) return b;
    for (const list of b.children ?? []) {
      const hit = findBlock(list, id);
      if (hit) return hit;
    }
  }
  return null;
}

export function locate(blocks: Block[], id: string, ref: ListRef = ROOT): Location | null {
  const i = blocks.findIndex((b) => b.id === id);
  if (i >= 0) return { ...ref, index: i };
  for (const b of blocks) {
    const lists = b.children ?? [];
    for (let c = 0; c < lists.length; c++) {
      const hit = locate(lists[c], id, { parentId: b.id, col: c });
      if (hit) return hit;
    }
  }
  return null;
}

export function getList(blocks: Block[], ref: ListRef): Block[] {
  if (ref.parentId === null) return blocks;
  return findBlock(blocks, ref.parentId)?.children?.[ref.col] ?? [];
}

export function parentType(blocks: Block[], ref: ListRef): BlockType | null {
  return ref.parentId === null ? null : findBlock(blocks, ref.parentId)?.type ?? null;
}

function setList(blocks: Block[], ref: ListRef, next: Block[]): Block[] {
  if (ref.parentId === null) return next;
  return mapBlocks(blocks, ref.parentId, (b) => {
    const children = [...(b.children ?? [])];
    children[ref.col] = next;
    return { ...b, children };
  });
}

export function mapBlocks(blocks: Block[], id: string, fn: (b: Block) => Block): Block[] {
  return blocks.map((b) => {
    if (b.id === id) return fn(b);
    if (!b.children) return b;
    return { ...b, children: b.children.map((list) => mapBlocks(list, id, fn)) };
  });
}

export function insertAt(blocks: Block[], loc: Location, block: Block): Block[] {
  const list = [...getList(blocks, loc)];
  list.splice(Math.max(0, Math.min(loc.index, list.length)), 0, block);
  return setList(blocks, loc, list);
}

export function removeBlock(blocks: Block[], id: string): Block[] {
  return blocks
    .filter((b) => b.id !== id)
    .map((b) => (b.children ? { ...b, children: b.children.map((l) => removeBlock(l, id)) } : b));
}

export function moveBlock(blocks: Block[], id: string, to: Location): Block[] {
  const from = locate(blocks, id);
  const block = findBlock(blocks, id);
  if (!from || !block) return blocks;
  if (!canContain(parentType(blocks, to), block.type)) return blocks;
  // A block can't be dropped inside itself.
  if (to.parentId && (to.parentId === id || findBlock(block.children?.flat() ?? [], to.parentId))) return blocks;
  let index = to.index;
  const sameList = from.parentId === to.parentId && from.col === to.col;
  if (sameList && from.index < index) index -= 1;
  return insertAt(removeBlock(blocks, id), { ...to, index }, block);
}

export function cloneWithNewIds(block: Block): Block {
  return {
    ...structuredClone(block),
    id: newId(),
    test: undefined, // one test at a time (abtest.ts)
    children: block.children?.map((list) => list.map(cloneWithNewIds)),
  };
}

// Every block on the step, flattened (used by "pick a block" settings).
export function allBlocks(blocks: Block[]): Block[] {
  return blocks.flatMap((b) => [b, ...allBlocks(b.children?.flat() ?? [])]);
}
