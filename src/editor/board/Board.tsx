"use client";

// The board: every page of the funnel side by side, drawn with the same
// renderer fans get. Zoom out to see them all, press anything to go to it.

import { Mail, Plus, TriangleAlert, Unlink } from "lucide-react";
import Link from "next/link";
import { createContext, memo, useContext, useDeferredValue, useLayoutEffect, useMemo, useRef, useState, type Dispatch, type MouseEvent, type PointerEvent, type ReactNode } from "react";
import { REGISTRY } from "@/blocks/registry";
import type { Issue } from "@/lib/checks";
import { flowOf, unreached } from "@/lib/flow";
import { allBlocks, findBlock, type ListRef } from "@/lib/tree";
import type { Block, BlockType, Funnel, Step } from "@/lib/types";
import { EditorRuntime } from "@/runtime/context";
import { BlockList, PageRoot, ShellContext, type Shell } from "@/runtime/RenderPage";
import type { Action } from "../store";
import type { Drop } from "./drop";
import { Flow } from "./Flow";
import { editInPlace, textAt } from "./inline";
import { Marks, type AddAt, type Hover } from "./Marks";
import { Upright } from "./Upright";
import { useGestures } from "./useGestures";
import type { BoardView, Insets } from "./view";

export type Device = "phone" | "tablet" | "desktop";
const WIDTH: Record<Device, number> = { phone: 390, tablet: 768, desktop: 1200 };
const END: Record<Device, number> = { phone: 360, tablet: 480, desktop: 780 }; // what comes after the pages
const HEIGHT: Record<Device, number> = { phone: 760, tablet: 900, desktop: 760 };

export type EmailLine = { id: string; subject: string; wait: number };

export function Board({
  view,
  funnel,
  stepId,
  selectedId,
  pageOpen,
  device,
  previewUnlocked,
  insets,
  issues,
  emails,
  drop,
  dragging,
  picking,
  dispatch,
  onAdd,
  onPage,
  onDeleted,
}: {
  view: BoardView;
  funnel: Funnel; // as the version on screen has it
  stepId: string;
  selectedId: string | null;
  pageOpen: boolean;
  device: Device;
  previewUnlocked: boolean;
  insets: Insets;
  issues: Issue[];
  emails: EmailLine[] | null;
  drop: Drop | null;
  dragging: boolean;
  picking: boolean;
  dispatch: Dispatch<Action>;
  onAdd: AddAt;
  onPage: (stepId: string | null) => void;
  onDeleted: (message: string) => void;
}) {
  const boardRef = useRef<HTMLDivElement>(null);
  const worldRef = useRef<HTMLDivElement>(null);
  const dragged = useGestures(view, boardRef, worldRef);
  const [hover, setHover] = useState<Hover>(null);
  const [typing, setTyping] = useState(false);
  // Typing only redraws the page being worked on; the others follow a beat later.
  const calm = useDeferredValue(funnel);

  const width = WIDTH[device];
  const stepOf = useMemo(() => {
    const at = new Map(funnel.steps.flatMap((s) => allBlocks(s.blocks).map((b) => [b.id, s.id] as const)));
    return (id: string) => at.get(id);
  }, [funnel]);
  const links = useMemo(() => flowOf(funnel), [funnel]);
  const lost = useMemo(() => new Set(unreached(funnel, links).map((s) => s.id)), [funnel, links]);
  const joins = useMemo(() => joinsAt(funnel), [funnel]);

  // Opens on the whole funnel, and settles as its photos arrive.
  useLayoutEffect(() => {
    const world = worldRef.current;
    if (!world) return;
    const settle = () => view.untouched && view.overview(view.all, 0);
    view.inset(insets);
    settle();
    const ro = new ResizeObserver(settle);
    ro.observe(world);
    ro.observe(boardRef.current!);
    return () => ro.disconnect();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once; insets have an effect of their own
  }, [view]);

  // Glides to whatever has just been chosen, wherever it was chosen.
  const was = useRef({ stepId, selectedId, pageOpen });
  useLayoutEffect(() => {
    view.inset(insets);
    const before = was.current;
    was.current = { stepId, selectedId, pageOpen };
    const page = view.frame(stepId);
    if (!page) return;
    const block = selectedId && boardRef.current?.querySelector(`[data-block-id="${selectedId}"]`);
    if (block) {
      if (before.selectedId === selectedId && before.stepId === stepId) return;
      view.touch();
      view.reveal(view.rectOf(block), page);
    } else if (before.stepId !== stepId || (pageOpen && !before.pageOpen)) {
      view.touch();
      view.page(page);
    }
  }, [view, stepId, selectedId, pageOpen, insets]);

  // A drawer opening moves the board over rather than covering the page, and
  // closing it puts the board back.
  const drawer = useRef({ left: insets.left, moved: 0 });
  useLayoutEffect(() => {
    const d = drawer.current;
    const by = insets.left - d.left;
    if (!by) return;
    d.left = insets.left;
    if (view.untouched) return view.overview(view.all, 300);
    const page = view.frame(stepId);
    const covered = page ? insets.left + 24 - (page.x * view.at.z + view.at.x) : 0;
    const dx = by > 0 ? Math.max(0, Math.min(by, covered)) : -d.moved;
    d.moved = by > 0 ? dx : 0;
    if (dx) view.glide({ ...view.at, x: view.at.x + dx }, 300);
  }, [view, insets.left, stepId]);

  // A new screen size: keep the page being worked on in front.
  const size = useRef(device);
  useLayoutEffect(() => {
    if (size.current === device) return;
    size.current = device;
    const page = view.frame(stepId);
    if (view.at.z >= 0.55 && page) view.page(page);
    else view.overview(view.all);
  }, [view, device, stepId]);

  const shell = useMemo<Shell>(() => ({ List: DropList, Item: PickItem }), []);

  const type = (item: HTMLElement, id: string, x: number, y: number) => {
    const block = findBlock(funnel.steps.find((s) => s.id === stepId)?.blocks ?? [], id);
    const el = block && textAt(item, x, y);
    if (!block || !el) return;
    const started = editInPlace(el, block.props, (patch) => {
      setTyping(false);
      if (patch) dispatch({ type: "updateProps", id, patch });
    });
    if (started) setTyping(true);
  };

  const onClick = (e: MouseEvent) => {
    if (dragged.current) return;
    const el = e.target as HTMLElement;
    if (el.closest("[data-on-top], [data-editing]")) return;
    const frame = el.closest<HTMLElement>("[data-frame]")?.dataset.frame;
    const empty = el.closest<HTMLElement>("[data-empty]");
    const item = el.closest<HTMLElement>("[data-block-id]");
    if (!frame) {
      dispatch({ type: "select", id: null });
      return onPage(null);
    }
    if (empty) {
      const list = empty.closest<HTMLElement>("[data-list]")!;
      return onAdd({ stepId: frame, parentId: list.dataset.parent || null, col: Number(list.dataset.col), index: 0 }, empty.getBoundingClientRect());
    }
    if (!item) return onPage(frame);
    const id = item.dataset.blockId!;
    if (id !== selectedId) return dispatch({ type: "select", id, stepId: frame });
    if (view.at.z >= 0.5) type(item, id, e.clientX, e.clientY);
  };

  const onMove = (e: PointerEvent) => {
    if (e.pointerType !== "mouse" || dragging) return;
    const el = e.target as HTMLElement;
    if (el.closest("[data-on-top]")) return;
    const item = boardRef.current?.dataset.panning === undefined ? el.closest<HTMLElement>("[data-block-id]") : null;
    if (!item) return hover && setHover(null);
    const r = item.getBoundingClientRect();
    const next: Hover = { id: item.dataset.blockId!, edge: view.at.z < 0.5 ? null : e.clientY < r.top + r.height / 2 ? "top" : "bottom" };
    if (next.id !== hover?.id || next.edge !== hover.edge) setHover(next);
  };

  const steps = funnel.steps;
  return (
    <div
      ref={boardRef}
      className="board absolute inset-0 overflow-hidden select-none"
      onClick={onClick}
      onPointerMove={onMove}
      onPointerLeave={() => setHover(null)}
      // Tabbing to something off screen must not scroll the board out of step with itself.
      onScroll={(e) => e.currentTarget.scrollTo(0, 0)}
      onKeyDown={(e) => {
        const id = (e.target as HTMLElement).dataset.blockId;
        const frame = (e.target as HTMLElement).closest<HTMLElement>("[data-frame]")?.dataset.frame;
        if (id && frame && e.key === "Enter") dispatch({ type: "select", id, stepId: frame });
      }}
    >
      <div ref={worldRef} className="absolute top-0 left-0 flex w-max origin-top-left items-start gap-32">
        {/* First, so the lines run behind the pages. */}
        <Flow view={view} funnel={calm} links={links} joins={joins} active={selectedId} layout={`${device}:${steps.map((s) => s.id).join()}:${emails?.length}`} />
        <ShellContext.Provider value={shell}>
          {steps.map((s, i) => {
            const active = s.id === stepId;
            const from = active ? funnel : calm;
            return (
              <div key={s.id} data-frame={s.id} className="relative" style={{ width }}>
                <PageName
                  view={view}
                  width={width}
                  n={i + 1}
                  step={s}
                  active={active}
                  fixes={issues.filter((x) => x.level === "fix" && !x.does && x.stepId === s.id).length}
                  lost={lost.has(s.id)}
                  onOpen={() => onPage(s.id)}
                />
                <Page funnel={from} step={from.steps.find((x) => x.id === s.id) ?? s} previewUnlocked={previewUnlocked} minHeight={HEIGHT[device]} />
              </div>
            );
          })}
        </ShellContext.Provider>

        <div className="flex flex-col gap-[6em]" style={{ width: END[device], fontSize: END[device] / 22.5 }}>
          <button
            type="button"
            data-on-top
            onClick={() => dispatch({ type: "addStep" })}
            className="group grid h-[24em] w-full place-items-center rounded-[20px] border-[3px] border-dashed border-foreground/15 text-muted-foreground transition-colors hover:border-foreground/40 hover:text-foreground"
          >
            <Upright view={view} span={END[device]} className="@container flex flex-col items-center gap-2 text-sm font-medium whitespace-nowrap">
              <span className="grid size-10 place-items-center rounded-full bg-foreground/10 @max-[4rem]:size-6 transition-colors group-hover:bg-foreground group-hover:text-background">
                <Plus className="size-5" aria-hidden />
              </span>
              <span className="@max-[6rem]:sr-only">Add a page</span>
            </Upright>
          </button>
          <Emails view={view} width={END[device]} funnelId={funnel.id} emails={emails} />
        </div>

        <Marks view={view} funnel={funnel} watch={funnel} stepOf={stepOf} selectedId={selectedId} hover={hover} drop={drop} dragging={dragging} busy={typing || picking} dispatch={dispatch} onAdd={onAdd} onDeleted={onDeleted} />
      </div>
    </div>
  );
}

const Page = memo(function Page({ funnel, step, previewUnlocked, minHeight }: { funnel: Funnel; step: Step; previewUnlocked: boolean; minHeight: number }) {
  return (
    <div className="overflow-hidden rounded-[20px] shadow-[0_24px_60px_-12px_rgb(0_0_0/0.6)]">
      <EditorRuntime funnel={funnel} step={step} previewUnlocked={previewUnlocked}>
        <div className="grid" style={{ minHeight }}>
          <PageRoot theme={funnel.theme}>
            <BlockList blocks={step.blocks} listRef={{ parentId: null, col: 0 }} />
          </PageRoot>
        </div>
      </EditorRuntime>
    </div>
  );
});

function PageName({ view, width, n, step, active, fixes, lost, onOpen }: { view: BoardView; width: number; n: number; step: Step; active: boolean; fixes: number; lost: boolean; onOpen: () => void }) {
  return (
    <Upright view={view} span={width} data-on-top className="@container absolute bottom-full left-0 origin-bottom-left pb-2.5">
      <button type="button" onClick={onOpen} title="Name, address and more" className={`flex h-8 max-w-full items-center gap-2 rounded-lg px-1.5 text-[0.8125rem] font-medium transition-colors hover:bg-foreground/10 hover:text-foreground ${active ? "text-foreground" : "text-muted-foreground"}`}>
        <span className={`grid size-5 shrink-0 place-items-center rounded-full text-[0.6875rem] font-semibold tabular-nums ${active ? "bg-foreground text-background" : "bg-foreground/12"} ${fixes > 0 ? "@max-[5rem]:bg-warn @max-[5rem]:text-background" : ""}`}>{n}</span>
        <span className="truncate @max-[6rem]:sr-only">{step.name || "Untitled page"}</span>
        {fixes > 0 && <TriangleAlert className="size-3.5 shrink-0 text-warn @max-[5rem]:hidden" aria-label={`${fixes} to fix`} />}
        {lost && <Unlink className="size-3.5 shrink-0 text-muted-foreground @max-[5rem]:hidden" aria-label="No button leads to this page yet" />}
      </button>
    </Upright>
  );
}

const waitWords = (days: number, i: number) => (i === 0 ? "As soon as they join" : days === 1 ? "A day later" : `${days} days later`);

// The first page where fans leave their email: the follow-up emails start there.
function joinsAt(funnel: Funnel) {
  for (const s of funnel.steps) {
    const form = allBlocks(s.blocks).find((b) => b.type === "form");
    if (form) return { stepId: s.id, blockId: form.id };
  }
  return null;
}

function Emails({ view, width, funnelId, emails }: { view: BoardView; width: number; funnelId: string; emails: EmailLine[] | null }) {
  return (
    <div data-emails className="relative">
      <Upright view={view} span={width} data-on-top className="@container absolute bottom-full left-0 flex origin-bottom-left items-center gap-2 pb-3.5 text-[0.8125rem] font-medium whitespace-nowrap text-muted-foreground">
        <Mail className="size-4 shrink-0 @max-[4rem]:hidden" aria-hidden />
        <span className="@max-[9rem]:sr-only">Follow-up emails</span>
      </Upright>
      <Link data-on-top href={`/edit/${funnelId}/emails`} className="group block overflow-hidden rounded-[20px] bg-card shadow-[0_24px_60px_-12px_rgb(0_0_0/0.6)] transition-colors hover:bg-accent">
        {emails?.length ? (
          <ol className="divide-y">
            {emails.slice(0, 6).map((e, i) => (
              <li key={e.id} className="px-[1.4em] py-[1em]">
                <p className="truncate text-[1.1em] font-medium">{e.subject || "No subject yet"}</p>
                <p className="mt-0.5 text-[1em] text-muted-foreground">{waitWords(e.wait, i)}</p>
              </li>
            ))}
            {emails.length > 6 && <li className="px-[1.4em] py-[1em] text-[1em] text-muted-foreground">{`and ${emails.length - 6} more`}</li>}
          </ol>
        ) : (
          <p className="p-[1.4em] text-[1.1em] leading-snug text-muted-foreground">
            <span className="font-medium text-foreground">Keep in touch by email.</span> Write what fans get after they join, once, and it sends itself.
          </p>
        )}
      </Link>
    </div>
  );
}

// ---------- what the renderer wraps each block and list in --------------------

const ParentType = createContext<BlockType | null>(null);

function DropList({ listRef, blocks, children }: { listRef: ListRef; blocks: Block[]; children: ReactNode }) {
  const parentType = useContext(ParentType);
  const root = listRef.parentId === null;
  return (
    <div data-list data-parent={listRef.parentId ?? ""} data-parent-type={root ? "" : (parentType ?? "")} data-col={listRef.col} className={`flex flex-col ${root ? "min-h-40" : "min-h-16"}`}>
      {children}
      {blocks.length === 0 && (
        <button
          type="button"
          data-empty
          className="my-2 flex min-h-20 cursor-pointer items-center justify-center gap-2 rounded-lg border-2 border-dashed border-[color-mix(in_srgb,var(--fb-text)_25%,transparent)] px-3 text-sm font-medium text-[var(--fb-muted)] transition-colors hover:border-select hover:text-select"
        >
          <Plus className="size-4 shrink-0" aria-hidden /> Add a block
        </button>
      )}
    </div>
  );
}

function PickItem({ block, children }: { block: Block; children: ReactNode }) {
  const def = REGISTRY[block.type];
  return (
    <div data-block-id={block.id} role="group" tabIndex={0} aria-label={`${def?.label ?? "Block"}. Press Enter to edit.`} className="relative">
      {/* Presses choose the block here, so its own buttons and links sleep. A block that holds others stays awake for them. */}
      {def?.lists ? <ParentType.Provider value={block.type}>{children}</ParentType.Provider> : <div inert>{children}</div>}
    </div>
  );
}
