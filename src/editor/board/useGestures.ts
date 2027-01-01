"use client";

import { useLayoutEffect, useRef, type RefObject } from "react";
import type { BoardView } from "./view";

// Every way to move around the board: scroll or two fingers to pan, pinch or
// Ctrl+scroll to zoom, drag an empty spot, the middle button or Space+drag.
// Returns whether the press that just ended was a drag, so it isn't also a click.

export function useGestures(view: BoardView, boardRef: RefObject<HTMLElement | null>, worldRef: RefObject<HTMLElement | null>) {
  const dragged = useRef(false);

  useLayoutEffect(() => {
    const board = boardRef.current;
    const world = worldRef.current;
    if (!board || !world) return;
    const detach = view.attach(board, world);
    const at = (e: { clientX: number; clientY: number }) => {
      const r = board.getBoundingClientRect();
      return [e.clientX - r.left, e.clientY - r.top] as const;
    };

    const onWheel = (e: WheelEvent) => {
      if ((e.target as HTMLElement).closest("[data-scrolls]")) return;
      e.preventDefault();
      const unit = e.deltaMode === 1 ? 16 : 1;
      const dx = e.deltaX * unit;
      const dy = e.deltaY * unit;
      if (e.ctrlKey || e.metaKey) {
        // A mouse wheel moves in big notches, a trackpad pinch in tiny ones.
        const [x, y] = at(e);
        return view.zoomAt(x, y, Math.exp(-dy * (Math.abs(dy) >= 40 ? 0.0022 : 0.012)));
      }
      view.pan(e.shiftKey && !dx ? -dy : -dx, e.shiftKey && !dx ? 0 : -dy);
    };

    // One finger or a drag pans; two fingers pinch.
    const fingers = new Map<number, { x: number; y: number }>();
    let space = false;
    let panning = false;
    const onDown = (e: PointerEvent) => {
      const el = e.target as HTMLElement;
      if (el.closest("[data-on-top], [data-editing], [data-grip]")) return;
      const empty = !el.closest("[data-frame], [data-live]");
      if (e.pointerType === "mouse" && !(e.button === 1 || (e.button === 0 && (space || empty)))) return;
      if (e.button === 1) e.preventDefault();
      dragged.current = false;
      panning = true;
      fingers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    };
    const onMove = (e: PointerEvent) => {
      const was = fingers.get(e.pointerId);
      if (!was) return;
      const dx = e.clientX - was.x;
      const dy = e.clientY - was.y;
      if (!dragged.current && Math.hypot(dx, dy) < 5) return;
      if (!dragged.current) board.dataset.panning = "";
      dragged.current = true;
      const [first, second] = [...fingers.entries()];
      if (second) {
        const other = first[0] === e.pointerId ? second[1] : first[1];
        const before = Math.hypot(was.x - other.x, was.y - other.y);
        const now = Math.hypot(e.clientX - other.x, e.clientY - other.y);
        const [x, y] = at({ clientX: (e.clientX + other.x) / 2, clientY: (e.clientY + other.y) / 2 });
        if (before > 0) view.zoomAt(x, y, now / before);
        view.pan(dx / 2, dy / 2);
      } else view.pan(dx, dy);
      fingers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    };
    const onUp = (e: PointerEvent) => {
      fingers.delete(e.pointerId);
      if (fingers.size || !panning) return;
      panning = false;
      delete board.dataset.panning;
      // The click comes straight after this, and needs to know.
      setTimeout(() => (dragged.current = false), 0);
    };

    const typing = (e: Event) => (e.target as HTMLElement).closest?.("input, textarea, select, button, a, [contenteditable], [role=dialog], [role=menu]");
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code !== "Space" || typing(e)) return;
      e.preventDefault();
      space = true;
      board.dataset.space = "";
    };
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code !== "Space") return;
      space = false;
      delete board.dataset.space;
    };
    const onBlur = () => {
      space = false;
      delete board.dataset.space;
    };
    const noAuto = (e: MouseEvent) => e.button === 1 && e.preventDefault(); // the round scroll cursor

    board.addEventListener("wheel", onWheel, { passive: false });
    board.addEventListener("pointerdown", onDown);
    board.addEventListener("mousedown", noAuto);
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onUp);
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);
    window.addEventListener("blur", onBlur);
    return () => {
      detach();
      board.removeEventListener("wheel", onWheel);
      board.removeEventListener("pointerdown", onDown);
      board.removeEventListener("mousedown", noAuto);
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onUp);
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
      window.removeEventListener("blur", onBlur);
    };
  }, [view, boardRef, worldRef]);

  return dragged;
}
