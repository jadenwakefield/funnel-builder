"use client";

// What sits over the pages: the outline and tools of the chosen block, the
// outline of the one under the pointer, the "+" between blocks, and the line
// that shows where a dragged block will land.

import { useDraggable } from "@dnd-kit/core";
import { ArrowDown, ArrowUp, Copy, GripVertical, Lock, Plus, Trash2 } from "lucide-react";
import { useLayoutEffect, useRef, useState, type Dispatch, type ReactNode } from "react";
import { blockName } from "@/blocks/registry";
import { findBlock, getList, locate, type Location } from "@/lib/tree";
import type { Block, Funnel } from "@/lib/types";
import type { Action } from "../store";
import type { Drop } from "./drop";
import { Upright } from "./Upright";
import type { BoardView, Rect } from "./view";

export type Hover = { id: string; edge: "top" | "bottom" | null } | null; // edge: where its "+" goes, if it has one
export type AddAt = (at: Location & { stepId: string }, from: DOMRect) => void;

// Where a block is on the board, kept right as it or its page changes.
function useRect(view: BoardView, id: string | null, watch: unknown): Rect | null {
  const [rect, setRect] = useState<{ id: string; r: Rect } | null>(null);
  useLayoutEffect(() => {
    const el = id && view.el?.querySelector(`[data-block-id="${id}"]`);
    if (!el || !id) return;
    const measure = () => {
      const r = view.rectOf(el);
      setRect((old) => (old?.id === id && Math.abs(old.r.x - r.x) + Math.abs(old.r.y - r.y) + Math.abs(old.r.w - r.w) + Math.abs(old.r.h - r.h) < 0.5 ? old : { id, r }));
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    const frame = el.closest("[data-frame]");
    if (frame) ro.observe(frame);
    return () => ro.disconnect();
  }, [view, id, watch]);
  return rect && rect.id === id ? rect.r : null;
}

function Outline({ view, rect, strong }: { view: BoardView; rect: Rect; strong?: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => view.subscribe(({ z }) => ref.current && (ref.current.style.outlineWidth = `${(strong ? 2 : 1.5) / z}px`)), [view, strong]);
  return <div ref={ref} aria-hidden className={`pointer-events-none absolute rounded-[6px] outline-solid ${strong ? "outline-select" : "outline-select/60"}`} style={{ left: rect.x, top: rect.y, width: rect.w, height: rect.h }} />;
}

export function Marks({
  view,
  funnel,
  watch,
  stepOf,
  selectedId,
  hover,
  drop,
  dragging,
  busy,
  dispatch,
  onAdd,
  onDeleted,
}: {
  view: BoardView;
  funnel: Funnel;
  watch: unknown;
  stepOf: (id: string) => string | undefined;
  selectedId: string | null;
  hover: Hover;
  drop: Drop | null;
  dragging: boolean;
  busy: boolean; // typing on the page, or picking a block to add
  dispatch: Dispatch<Action>;
  onAdd: AddAt;
  onDeleted: (message: string) => void;
}) {
  const selected = useRect(view, selectedId, watch);
  const hovered = useRect(view, hover?.id ?? null, watch);
  const blocksOf = (id: string) => funnel.steps.find((s) => s.id === stepOf(id))?.blocks ?? [];
  const block = selectedId ? findBlock(blocksOf(selectedId), selectedId) : null;

  const plus = (id: string, rect: Rect, edge: "top" | "bottom") => {
    const stepId = stepOf(id);
    const loc = locate(blocksOf(id), id);
    if (!stepId || !loc) return null;
    return (
      <Upright key={`${id}${edge}`} view={view} data-on-top shift="translate(-50%, -50%)" className="pointer-events-auto absolute z-10" style={{ left: rect.x + rect.w / 2, top: edge === "top" ? rect.y : rect.y + rect.h }}>
        <button
          type="button"
          aria-label={edge === "top" ? "Add a block above" : "Add a block below"}
          title={edge === "top" ? "Add above" : "Add below"}
          onClick={(e) => {
            e.stopPropagation();
            onAdd({ ...loc, stepId, index: edge === "top" ? loc.index : loc.index + 1 }, e.currentTarget.getBoundingClientRect());
          }}
          className="grid size-7 place-items-center rounded-full bg-select text-background shadow-lg transition-transform hover:scale-115 focus-visible:scale-115"
        >
          <Plus className="size-4" strokeWidth={2.5} aria-hidden />
        </button>
      </Upright>
    );
  };

  return (
    <div className="pointer-events-none absolute top-0 left-0 z-20 font-sans">
      {!dragging && hover && hovered && hover.id !== selectedId && (
        <>
          <Outline view={view} rect={hovered} />
          {!busy && hover.edge && plus(hover.id, hovered, hover.edge)}
        </>
      )}
      {selected && block && (
        <>
          <Outline view={view} rect={selected} strong />
          {!dragging && !busy && plus(block.id, selected, "bottom")}
          {!busy && <Tools view={view} rect={selected} block={block} blocks={blocksOf(block.id)} dispatch={dispatch} hidden={dragging} onDeleted={onDeleted} />}
        </>
      )}
      {drop && (
        <Upright view={view} span={drop.line.w} shift="translateY(-50%)" className="absolute origin-left" style={{ left: drop.line.x, top: drop.line.y }}>
          <span className="block h-[3px] w-full rounded-full bg-select shadow-[0_0_0_4px_color-mix(in_srgb,var(--select)_25%,transparent)]" />
        </Upright>
      )}
    </div>
  );
}

// A short row of tools over the chosen block. It stays in view while a long
// block is scrolled past.
function Tools({ view, rect, block, blocks, dispatch, hidden, onDeleted }: { view: BoardView; rect: Rect; block: Block; blocks: Block[]; dispatch: Dispatch<Action>; hidden: boolean; onDeleted: (message: string) => void }) {
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(
    () =>
      view.subscribe(({ x, y, z }) => {
        const el = ref.current;
        if (!el) return;
        const { left, top, w } = view.room();
        const H = 40;
        const blockTop = rect.y * z + y;
        const above = blockTop - H - 10;
        // Off the top: hold at the edge while any of the block still shows.
        const sy = Math.max(top + 10, Math.min(above, 1e6));
        const last = blockTop + rect.h * z - H - 10;
        const cx = Math.min(Math.max((rect.x + rect.w / 2) * z + x, left + 130), left + w - 130);
        el.style.left = `${(cx - x) / z}px`;
        el.style.top = `${((above >= top + 10 ? sy : Math.min(sy, Math.max(above, last))) - y) / z}px`;
        el.style.transform = `translateX(-50%) scale(${1 / z})`;
        // From across the board there's nothing to grab.
        el.style.visibility = z < 0.34 ? "hidden" : "visible";
      }),
    [view, rect],
  );
  const { setNodeRef, listeners, attributes } = useDraggable({ id: `move:${block.id}`, data: { move: block.id, type: block.type } });
  const loc = locate(blocks, block.id);
  const count = loc ? getList(blocks, loc).length : 0;
  const name = blockName(block.type);
  return (
    <div ref={ref} data-on-top role="toolbar" aria-label={`${name} tools`} onClick={(e) => e.stopPropagation()} className={`pointer-events-auto absolute z-30 flex h-10 origin-top items-center gap-0.5 rounded-xl border bg-popover p-1 text-foreground shadow-2xl transition-opacity ${hidden ? "opacity-0" : ""}`}>
      <button ref={setNodeRef} type="button" data-grip {...listeners} {...attributes} aria-label={`Drag ${name}`} title="Drag to move" className="flex h-8 cursor-grab touch-none items-center gap-1.5 rounded-lg pr-2.5 pl-1.5 text-[0.8125rem] font-medium hover:bg-accent active:cursor-grabbing">
        <GripVertical className="size-4 text-muted-foreground" aria-hidden />
        <span className="whitespace-nowrap">{name}</span>
        {!!block.unlock?.when.length && <Lock className="size-3.5 text-muted-foreground" aria-label="Locked" />}
      </button>
      <span className="mx-0.5 h-5 w-px bg-border" aria-hidden />
      <Tool label="Move up" keys="Alt+↑" disabled={!loc || loc.index === 0} onClick={() => dispatch({ type: "nudge", id: block.id, dir: -1 })}>
        <ArrowUp />
      </Tool>
      <Tool label="Move down" keys="Alt+↓" disabled={!loc || loc.index >= count - 1} onClick={() => dispatch({ type: "nudge", id: block.id, dir: 1 })}>
        <ArrowDown />
      </Tool>
      <Tool label="Duplicate" keys="Ctrl+D" onClick={() => dispatch({ type: "duplicate", id: block.id })}>
        <Copy />
      </Tool>
      <Tool label="Delete" keys="Delete" onClick={() => {
          dispatch({ type: "remove", id: block.id });
          onDeleted(`Deleted ${name.toLowerCase()}`);
        }}>
        <Trash2 />
      </Tool>
    </div>
  );
}

function Tool({ label, keys, onClick, disabled, children }: { label: string; keys: string; onClick: () => void; disabled?: boolean; children: ReactNode }) {
  return (
    <button type="button" aria-label={label} title={`${label} (${keys})`} disabled={disabled} onClick={onClick} className="grid size-8 place-items-center rounded-lg text-muted-foreground hover:bg-accent hover:text-foreground disabled:opacity-30 disabled:hover:bg-transparent [&_svg]:size-4">
      {children}
    </button>
  );
}
