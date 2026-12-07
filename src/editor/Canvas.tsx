"use client";

// The page in the middle of the editor. It draws the page with the same
// renderer visitors get, and adds selection, a small toolbar and drag and drop
// (mouse, touch and keyboard) through ShellContext.

import {
  closestCenter,
  DndContext,
  KeyboardSensor,
  PointerSensor,
  pointerWithin,
  useDroppable,
  useSensor,
  useSensors,
  type CollisionDetection,
  type DragEndEvent,
} from "@dnd-kit/core";
import { SortableContext, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { ArrowDown, ArrowUp, Copy, GripVertical, Plus, Trash2 } from "lucide-react";
import { createContext, useContext, useId, useMemo, type Dispatch, type ReactNode } from "react";
import { REGISTRY } from "@/blocks/registry";
import type { Block, Funnel, Step } from "@/lib/types";
import { getList, listKey, locate, parseListKey, type ListRef } from "@/lib/tree";
import { EditorRuntime } from "@/runtime/context";
import { BlockList, PageRoot, ShellContext, type Shell } from "@/runtime/RenderPage";
import type { Action } from "./store";

export type Device = "phone" | "tablet" | "desktop";
export const DEVICE_WIDTH: Record<Device, string> = { phone: "375px", tablet: "768px", desktop: "100%" };

type CanvasCtx = {
  selectedId: string | null;
  insertTarget: ListRef | null;
  dispatch: Dispatch<Action>;
  setInsertTarget: (ref: ListRef | null) => void;
};
const Ctx = createContext<CanvasCtx | null>(null);
const useCanvas = () => useContext(Ctx)!;

// Nested lists: prefer whatever is under the pointer, then the nearest block.
const collision: CollisionDetection = (args) => {
  const hits = pointerWithin(args);
  return hits.length ? hits : closestCenter(args);
};

export function Canvas({
  funnel,
  step,
  selectedId,
  device,
  previewUnlocked,
  insertTarget,
  setInsertTarget,
  dispatch,
}: {
  funnel: Funnel;
  step: Step;
  selectedId: string | null;
  device: Device;
  previewUnlocked: boolean;
  insertTarget: ListRef | null;
  setInsertTarget: (ref: ListRef | null) => void;
  dispatch: Dispatch<Action>;
}) {
  // Same id on the server and in the browser, so dnd-kit's aria ids match after hydration.
  const dndId = useId();
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  const onDragEnd = ({ active, over }: DragEndEvent) => {
    if (!over || active.id === over.id) return;
    const id = String(active.id);
    const overId = String(over.id);
    const listRef = parseListKey(overId);
    if (listRef) {
      // Dropped on a list (an empty column, or the space under a list): add to its end.
      dispatch({ type: "move", id, to: { ...listRef, index: getList(step.blocks, listRef).length } });
      return;
    }
    const from = locate(step.blocks, id);
    const to = locate(step.blocks, overId);
    if (!from || !to) return;
    const sameList = from.parentId === to.parentId && from.col === to.col;
    // Same list and moving down: land after the block we're over.
    const index = sameList && from.index < to.index ? to.index + 1 : to.index;
    dispatch({ type: "move", id, to: { ...to, index } });
  };

  const shell = useMemo<Shell>(() => ({ List: SortableList, Item: SortableItem }), []);
  const ctx = useMemo(() => ({ selectedId, insertTarget, dispatch, setInsertTarget }), [selectedId, insertTarget, dispatch, setInsertTarget]);

  return (
    <div
      className="min-h-full p-3 sm:p-6"
      onClick={() => {
        dispatch({ type: "select", id: null });
        setInsertTarget(null);
      }}
    >
      <div
        className="mx-auto overflow-hidden rounded-xl bg-white shadow-lg ring-1 ring-zinc-200 transition-[max-width] duration-300"
        style={{ maxWidth: DEVICE_WIDTH[device], width: "100%" }}
      >
        <Ctx.Provider value={ctx}>
          <EditorRuntime funnel={funnel} step={step} previewUnlocked={previewUnlocked}>
            <ShellContext.Provider value={shell}>
              <DndContext id={dndId} sensors={sensors} collisionDetection={collision} onDragEnd={onDragEnd}>
                <PageRoot theme={funnel.theme} className="min-h-[70vh]">
                  <BlockList blocks={step.blocks} listRef={{ parentId: null, col: 0 }} />
                </PageRoot>
              </DndContext>
            </ShellContext.Provider>
          </EditorRuntime>
        </Ctx.Provider>
      </div>
    </div>
  );
}

function SortableList({ listRef, blocks, children }: { listRef: ListRef; blocks: Block[]; children: ReactNode }) {
  const { insertTarget, setInsertTarget } = useCanvas();
  const key = listKey(listRef);
  const { setNodeRef, isOver } = useDroppable({ id: key });
  const isTarget = insertTarget !== null && listKey(insertTarget) === key;
  const isRoot = listRef.parentId === null;

  return (
    <SortableContext id={key} items={blocks.map((b) => b.id)} strategy={verticalListSortingStrategy}>
      <div ref={setNodeRef} className={`flex flex-col ${isRoot ? "min-h-40" : "min-h-16"}`}>
        {children}
        {(blocks.length === 0 || isTarget) && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              setInsertTarget(isTarget ? null : listRef);
            }}
            className={`my-2 flex min-h-14 items-center justify-center gap-2 rounded-lg border-2 border-dashed px-3 text-sm font-medium transition ${
              isTarget || isOver
                ? "border-blue-500 bg-blue-500/10 text-blue-600"
                : "border-[color-mix(in_srgb,var(--fb-text)_25%,transparent)] text-[var(--fb-muted)] hover:border-blue-400 hover:text-blue-500"
            }`}
          >
            <Plus className="size-4 shrink-0" />
            {isTarget ? "Pick a block to add it here" : "Add a block here"}
          </button>
        )}
      </div>
    </SortableContext>
  );
}

function SortableItem({ block, children }: { block: Block; listRef: ListRef; index: number; children: ReactNode }) {
  const { selectedId, dispatch, setInsertTarget } = useCanvas();
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } = useSortable({ id: block.id });
  const selected = selectedId === block.id;
  const def = REGISTRY[block.type];
  const isContainer = !!def.lists;

  const stop = (fn: () => void) => (e: React.MouseEvent) => {
    e.stopPropagation();
    fn();
  };

  return (
    <div
      ref={setNodeRef}
      style={{ transform: CSS.Translate.toString(transform), transition }}
      className={`group/item relative rounded-md outline-offset-2 ${isDragging ? "z-20 opacity-60" : ""} ${
        selected ? "outline-2 outline-blue-500" : "outline-1 outline-transparent hover:outline-blue-400/70"
      }`}
      onClick={stop(() => {
        dispatch({ type: "select", id: block.id });
        setInsertTarget(null);
      })}
    >
      <div
        className={`absolute -top-3 left-2 z-10 items-center gap-0.5 rounded-md bg-blue-600 px-1 py-0.5 font-sans text-[11px] font-medium text-white shadow ${
          selected ? "flex" : "hidden group-hover/item:flex"
        }`}
      >
        <button
          ref={setActivatorNodeRef}
          type="button"
          {...attributes}
          {...listeners}
          aria-label={`Drag ${def.label}`}
          className="cursor-grab touch-none rounded p-0.5 hover:bg-white/20 active:cursor-grabbing"
          onClick={(e) => e.stopPropagation()}
        >
          <GripVertical className="size-3.5" />
        </button>
        <span className="px-1">{def.label}</span>
        {block.unlock?.when.length ? <span className="rounded bg-white/20 px-1">Locked</span> : null}
        {selected && (
          <>
            <ToolButton label="Move up" onClick={stop(() => dispatch({ type: "nudge", id: block.id, dir: -1 }))}>
              <ArrowUp className="size-3.5" />
            </ToolButton>
            <ToolButton label="Move down" onClick={stop(() => dispatch({ type: "nudge", id: block.id, dir: 1 }))}>
              <ArrowDown className="size-3.5" />
            </ToolButton>
            <ToolButton label="Duplicate" onClick={stop(() => dispatch({ type: "duplicate", id: block.id }))}>
              <Copy className="size-3.5" />
            </ToolButton>
            <ToolButton label="Delete" onClick={stop(() => dispatch({ type: "remove", id: block.id }))}>
              <Trash2 className="size-3.5" />
            </ToolButton>
          </>
        )}
      </div>
      {/* In the editor, taps select the block instead of pressing its buttons or links. */}
      <div className={isContainer ? "" : "[&_a]:pointer-events-none [&_button]:pointer-events-none [&_input]:pointer-events-none [&_label]:pointer-events-none"}>
        {children}
      </div>
    </div>
  );
}

function ToolButton({ label, onClick, children }: { label: string; onClick: (e: React.MouseEvent) => void; children: ReactNode }) {
  return (
    <button type="button" aria-label={label} title={label} onClick={onClick} className="rounded p-0.5 hover:bg-white/20">
      {children}
    </button>
  );
}
