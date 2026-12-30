// Where a dragged block would land, read from what's under the pointer.

import { canContain, type Location } from "@/lib/tree";
import type { BlockType } from "@/lib/types";
import type { BoardView, Rect } from "./view";

export type Drop = Location & { stepId: string; line: Rect };

const itemsOf = (list: Element) => [...list.querySelectorAll<HTMLElement>("[data-block-id]")].filter((el) => el.parentElement?.closest("[data-list]") === list);

export function dropAt(view: BoardView, x: number, y: number, type: BlockType, movingId?: string): Drop | null {
  const under = document.elementFromPoint(x, y);
  const frame = under?.closest<HTMLElement>("[data-frame]");
  if (!frame) return null;
  let list: HTMLElement | null = under!.closest<HTMLElement>("[data-list]") ?? frame.querySelector<HTMLElement>("[data-list]");
  for (; list; list = list.parentElement?.closest<HTMLElement>("[data-list]") ?? null) {
    // Not inside itself, and only where this kind of block can go.
    if (movingId && list.closest(`[data-block-id="${movingId}"]`)) continue;
    if (canContain((list.dataset.parentType as BlockType) || null, type)) break;
  }
  if (!list) return null;
  const items = itemsOf(list);
  const index = items.filter((el) => {
    const r = el.getBoundingClientRect();
    return r.top + r.height / 2 < y;
  }).length;
  const box = view.rectOf(list);
  const before = items[index - 1] && view.rectOf(items[index - 1]);
  const after = items[index] && view.rectOf(items[index]);
  const at = before && after ? (before.y + before.h + after.y) / 2 : after ? after.y : before ? before.y + before.h : box.y + box.h / 2;
  return { stepId: frame.dataset.frame!, parentId: list.dataset.parent || null, col: Number(list.dataset.col), index, line: { x: box.x, y: at, w: box.w, h: 0 } };
}
