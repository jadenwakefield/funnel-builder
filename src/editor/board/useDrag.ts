"use client";

import type { DragEndEvent, DragStartEvent } from "@dnd-kit/core";
import { useCallback, useEffect, useRef, useState, type Dispatch } from "react";
import { locate } from "@/lib/tree";
import type { BlockType, Funnel } from "@/lib/types";
import type { Action } from "../store";
import { dropAt, type Drop } from "./drop";
import type { BoardView } from "./view";

// Dragging a block to anywhere on any page, or a new one in from the Add list.
// Near the edge the board moves along, so nothing is out of reach.

export type Dragged = { type: BlockType; move?: string };
const EDGE = 56;

export function useDrag(view: BoardView, funnel: Funnel, dispatch: Dispatch<Action>) {
  const [dragged, setDragged] = useState<Dragged | null>(null);
  const [drop, setDrop] = useState<Drop | null>(null);
  const last = useRef<Drop | null>(null);

  useEffect(() => {
    if (!dragged) return;
    let at: { x: number; y: number } | null = null;
    let frame = 0;
    const onMove = (e: PointerEvent) => (at = { x: e.clientX, y: e.clientY });
    const tick = () => {
      frame = requestAnimationFrame(tick);
      const board = view.el?.getBoundingClientRect();
      if (!at || !board) return;
      const { left, top, w, h } = view.room();
      const x = at.x - board.left - left;
      const y = at.y - board.top - top;
      if (x > 0 && y > 0 && x < w && y < h) {
        const push = (v: number, size: number) => (v < EDGE ? (EDGE - v) / 4 : v > size - EDGE ? -(v - (size - EDGE)) / 4 : 0);
        const dx = push(x, w);
        const dy = push(y, h);
        if (dx || dy) view.pan(dx, dy);
      }
      const next = dropAt(view, at.x, at.y, dragged.type, dragged.move);
      if (JSON.stringify(next) !== JSON.stringify(last.current)) {
        last.current = next;
        setDrop(next);
      }
    };
    window.addEventListener("pointermove", onMove);
    frame = requestAnimationFrame(tick);
    return () => {
      window.removeEventListener("pointermove", onMove);
      cancelAnimationFrame(frame);
    };
  }, [view, dragged]);

  const stop = useCallback(() => {
    last.current = null;
    setDrop(null);
    setDragged(null);
  }, []);

  const onDragStart = useCallback((e: DragStartEvent) => setDragged((e.active.data.current as Dragged | undefined) ?? null), []);
  const onDragEnd = useCallback(
    (e: DragEndEvent) => {
      const what = e.active.data.current as Dragged | undefined;
      const to = last.current;
      stop();
      if (!what || !to) return;
      const { stepId, parentId, col, index } = to;
      const at = { parentId, col, index };
      if (!what.move) return dispatch({ type: "addBlock", blockType: what.type, at, stepId });
      const from = funnel.steps.find((s) => locate(s.blocks, what.move!));
      const was = from && locate(from.blocks, what.move);
      if (!from || !was) return;
      // Put back where it was: nothing to undo.
      if (from.id === stepId && was.parentId === at.parentId && was.col === at.col && (at.index === was.index || at.index === was.index + 1)) return;
      dispatch({ type: "move", id: what.move, to: at, stepId: from.id, toStep: stepId });
    },
    [funnel, dispatch, stop],
  );

  return { dragged, drop, onDragStart, onDragEnd, onDragCancel: stop };
}
