"use client";

// What sits around the board: the rail of tools, the panels that slide in over
// it, the list of pages, and the zoom controls.

import { closestCenter, DndContext, KeyboardSensor, PointerSensor, useSensor, useSensors, type DragEndEvent } from "@dnd-kit/core";
import { arrayMove, SortableContext, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { Copy, Files, GripVertical, Link2, Lock, LockOpen, Mail, Maximize, Minus, Monitor, Palette, Plus, SlidersHorizontal, Smartphone, Tablet, Trash2, X, type LucideIcon } from "lucide-react";
import Link from "next/link";
import { useId, useSyncExternalStore, type Dispatch, type ReactNode } from "react";
import type { Funnel, Step } from "@/lib/types";
import type { Device } from "./board/Board";
import type { BoardView, Insets } from "./board/view";
import type { Action } from "./store";

export type Drawer = "add" | "pages" | "look" | "link";

export const DRAWERS: Record<Drawer, { label: string; title: string; icon: LucideIcon }> = {
  add: { label: "Add", title: "Add a block", icon: Plus },
  pages: { label: "Pages", title: "Pages", icon: Files },
  look: { label: "Look", title: "Look", icon: Palette },
  link: { label: "Link", title: "Link and sharing", icon: Link2 },
};

export function Rail({ open, onOpen, funnelId, canEdit, editing, onEdit }: { open: Drawer | null; onOpen: (d: Drawer | null) => void; funnelId: string; canEdit: boolean; editing: boolean; onEdit: () => void }) {
  const item = (on: boolean) =>
    `flex min-w-0 flex-1 flex-col items-center justify-center gap-1 rounded-md py-2 text-[0.6875rem] font-medium transition-colors lg:h-[3.75rem] lg:flex-none disabled:opacity-35 ${on ? "bg-foreground/12 text-foreground" : "text-muted-foreground hover:bg-foreground/[0.06] hover:text-foreground"}`;
  return (
    <nav aria-label="Tools" className="z-40 flex shrink-0 gap-1 border-t bg-background p-1.5 pb-[max(0.375rem,env(safe-area-inset-bottom))] lg:w-[4.75rem] lg:flex-col lg:border-t-0 lg:border-r lg:p-2">
      {(Object.keys(DRAWERS) as Drawer[]).map((d) => {
        const { label, icon: Icon } = DRAWERS[d];
        return (
          <button key={d} type="button" aria-expanded={open === d} onClick={() => onOpen(open === d ? null : d)} className={item(open === d)}>
            <Icon className="size-5" strokeWidth={1.75} aria-hidden />
            {label}
          </button>
        );
      })}
      <Link href={`/edit/${funnelId}/emails`} className={`${item(false)} max-lg:hidden`}>
        <Mail className="size-5" strokeWidth={1.75} aria-hidden />
        Emails
      </Link>
      <button type="button" aria-expanded={editing} disabled={!canEdit} onClick={onEdit} className={`${item(editing)} lg:hidden`}>
        <SlidersHorizontal className="size-5" strokeWidth={1.75} aria-hidden />
        Edit
      </button>
    </nav>
  );
}

// A panel over the board: at the side on a computer, from the bottom on a phone.
export function Side({ side, open, title, icon: Icon, onClose, children }: { side: "left" | "right"; open: boolean; title: string; icon?: LucideIcon; onClose: () => void; children: ReactNode }) {
  if (!open) return null;
  return (
    <aside
      aria-label={title}
      data-scrolls
      className={`absolute inset-x-0 bottom-0 z-30 flex h-[58%] animate-in flex-col rounded-t-xl border-t bg-background shadow-2xl duration-200 ease-out max-lg:slide-in-from-bottom lg:top-0 lg:h-auto lg:w-80 lg:rounded-none lg:border-t-0 lg:shadow-none ${
        side === "left" ? "lg:right-auto lg:border-r lg:slide-in-from-left" : "lg:left-auto lg:border-l lg:slide-in-from-right"
      }`}
    >
      <header className="flex shrink-0 items-center gap-2.5 py-3 pr-3 pl-5">
        {Icon && <Icon className="size-4 shrink-0 text-muted-foreground" aria-hidden />}
        <h2 className="min-w-0 flex-1 truncate text-[0.9375rem] font-semibold">{title}</h2>
        <button type="button" onClick={onClose} aria-label="Close" className="grid size-8 place-items-center rounded-md text-muted-foreground hover:bg-accent hover:text-foreground">
          <X className="size-4" />
        </button>
      </header>
      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 pt-1 pb-8">{children}</div>
    </aside>
  );
}

// ---------- pages ----------------------------------------------------------------

export function PageList({ funnel, stepId, dispatch, onPick, onDelete }: { funnel: Funnel; stepId: string; dispatch: Dispatch<Action>; onPick: (stepId: string) => void; onDelete: (step: Step) => void }) {
  const id = useId();
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 5 } }), useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }));
  const ids = funnel.steps.map((s) => s.id);
  const onDragEnd = ({ active, over }: DragEndEvent) => {
    if (over && active.id !== over.id) dispatch({ type: "orderSteps", ids: arrayMove(ids, ids.indexOf(String(active.id)), ids.indexOf(String(over.id))) });
  };
  return (
    <div className="-mx-2">
      <DndContext id={id} sensors={sensors} collisionDetection={closestCenter} onDragEnd={onDragEnd}>
        <SortableContext items={ids} strategy={verticalListSortingStrategy}>
          <ol className="space-y-0.5">
            {funnel.steps.map((s, i) => (
              <PageRow key={s.id} step={s} n={i + 1} on={s.id === stepId} only={funnel.steps.length === 1} onPick={() => onPick(s.id)} onCopy={() => dispatch({ type: "duplicateStep", stepId: s.id })} onDelete={() => onDelete(s)} />
            ))}
          </ol>
        </SortableContext>
      </DndContext>
      <button type="button" onClick={() => dispatch({ type: "addStep" })} className="mt-2 flex h-10 w-full items-center gap-2.5 rounded-md px-2.5 text-sm font-medium hover:bg-accent">
        <Plus className="size-4" aria-hidden /> Add a page
      </button>
      <p className="mt-4 px-2.5 text-[0.8125rem] leading-snug text-muted-foreground">Fans start on the first page. Buttons and forms take them to the others.</p>
    </div>
  );
}

function PageRow({ step, n, on, only, onPick, onCopy, onDelete }: { step: Step; n: number; on: boolean; only: boolean; onPick: () => void; onCopy: () => void; onDelete: () => void }) {
  const { setNodeRef, setActivatorNodeRef, attributes, listeners, transform, transition, isDragging } = useSortable({ id: step.id });
  const tool = "grid size-7 place-items-center rounded-md text-muted-foreground hover:bg-foreground/10 hover:text-foreground disabled:opacity-30";
  return (
    <li ref={setNodeRef} style={{ transform: CSS.Translate.toString(transform), transition }} className={`group flex items-center rounded-md pr-1.5 ${isDragging ? "relative z-10 bg-accent shadow-xl" : on ? "bg-foreground/[0.08]" : "hover:bg-foreground/[0.05]"}`}>
      <button ref={setActivatorNodeRef} type="button" {...attributes} {...listeners} aria-label={`Drag ${step.name} to a new place`} className="cursor-grab touch-none py-3 pr-0.5 pl-1.5 text-muted-foreground/50 hover:text-foreground active:cursor-grabbing">
        <GripVertical className="size-4" aria-hidden />
      </button>
      <button type="button" onClick={onPick} aria-current={on ? "page" : undefined} className="flex min-w-0 flex-1 items-center gap-2.5 py-2.5 text-left text-sm">
        <span className="w-4 shrink-0 text-center text-muted-foreground tabular-nums">{n}</span>
        <span className="truncate font-medium">{step.name || "Untitled page"}</span>
      </button>
      <span className={`flex shrink-0 ${on ? "" : "opacity-0 group-focus-within:opacity-100 group-hover:opacity-100"}`}>
        <button type="button" aria-label={`Duplicate ${step.name}`} title="Duplicate" onClick={onCopy} className={tool}>
          <Copy className="size-3.5" aria-hidden />
        </button>
        <button type="button" aria-label={`Delete ${step.name}`} title="Delete" disabled={only} onClick={onDelete} className={tool}>
          <Trash2 className="size-3.5" aria-hidden />
        </button>
      </span>
    </li>
  );
}

// ---------- zoom and screen size --------------------------------------------------

const DEVICES: { id: Device; label: string; icon: LucideIcon }[] = [
  { id: "phone", label: "Phone", icon: Smartphone },
  { id: "tablet", label: "Tablet", icon: Tablet },
  { id: "desktop", label: "Computer", icon: Monitor },
];

export function Controls({ view, insets, device, setDevice, hasLocks, unlocked, setUnlocked }: { view: BoardView; insets: Insets; device: Device; setDevice: (d: Device) => void; hasLocks: boolean; unlocked: boolean; setUnlocked: (v: boolean) => void }) {
  const percent = useSyncExternalStore(view.watch, view.percent, () => 100);
  const b = "flex h-8 min-w-8 items-center justify-center gap-1.5 rounded-[9px] text-muted-foreground transition-colors hover:bg-foreground/10 hover:text-foreground";
  const line = <span className="mx-1 h-5 w-px bg-border" aria-hidden />;
  return (
    <div
      data-scrolls
      className="absolute z-20 flex -translate-x-1/2 items-center rounded-lg border bg-popover/95 p-1 shadow-2xl backdrop-blur transition-[left] duration-300 ease-out"
      style={{ left: `calc(50% + ${(insets.left - insets.right) / 2}px)`, bottom: 14 }}
    >
      <div className="contents max-sm:hidden">
        <div role="group" aria-label="Screen size" className="flex">
          {DEVICES.map((d) => (
            <button key={d.id} type="button" title={d.label} aria-label={d.label} aria-pressed={device === d.id} onClick={() => setDevice(d.id)} className={`${b} ${device === d.id ? "bg-foreground/15 text-foreground" : ""}`}>
              <d.icon className="size-4" />
            </button>
          ))}
        </div>
        {line}
      </div>
      {hasLocks && (
        <>
          <button type="button" aria-pressed={unlocked} title="See locked blocks as fans do once they unlock" onClick={() => setUnlocked(!unlocked)} className={`${b} px-2.5 text-[0.8125rem] font-medium whitespace-nowrap ${unlocked ? "bg-foreground/15 text-foreground" : ""}`}>
            {unlocked ? <LockOpen className="size-4" aria-hidden /> : <Lock className="size-4" aria-hidden />}
            {unlocked ? "Unlocked" : "Locked"}
          </button>
          {line}
        </>
      )}
      <div className="contents max-sm:hidden">
        <button type="button" title="Zoom out (-)" aria-label="Zoom out" onClick={() => view.zoomTo(view.at.z / 1.3)} className={b}>
          <Minus className="size-4" />
        </button>
        <button type="button" title="Zoom to 100% (Shift+0)" onClick={() => view.zoomTo(1)} className={`${b} w-12 text-[0.8125rem] font-medium tabular-nums`}>
          {percent}%
        </button>
        <button type="button" title="Zoom in (+)" aria-label="Zoom in" onClick={() => view.zoomTo(view.at.z * 1.3)} className={b}>
          <Plus className="size-4" />
        </button>
        {line}
      </div>
      <button type="button" title="See every page (Shift+1)" onClick={() => view.overview(view.all)} className={`${b} px-2.5 text-[0.8125rem] font-medium whitespace-nowrap`}>
        <Maximize className="size-4" aria-hidden /> All pages
      </button>
    </div>
  );
}
