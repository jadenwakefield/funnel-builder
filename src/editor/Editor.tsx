"use client";

// The editor. Every page of the funnel lies side by side on one board; press
// anything to go to it and change it. Tools are on the left, the chosen block
// or page on the right. On a phone the panels come up from the bottom.

import { DndContext, DragOverlay, PointerSensor, useSensor, useSensors } from "@dnd-kit/core";
import { FileText } from "lucide-react";
import { useCallback, useDeferredValue, useEffect, useId, useMemo, useReducer, useRef, useState, useSyncExternalStore, type Dispatch } from "react";
import { toast } from "sonner";
import { saveDraft } from "@/app/actions/funnels";
import { blockName, REGISTRY } from "@/blocks/registry";
import { Toaster } from "@/components/ui/sonner";
import { withVersion } from "@/lib/abtest";
import { checkFunnel, type Issue } from "@/lib/checks";
import { allBlocks, findBlock, parentType, type Location } from "@/lib/tree";
import type { BlockType, Funnel, Step } from "@/lib/types";
import { AddPanel, BlockPicker } from "./BlockPicker";
import { Board, type Device, type EmailLine } from "./board/Board";
import { useDrag } from "./board/useDrag";
import { BoardView, type Insets } from "./board/view";
import { draftChannel } from "./channel";
import { OwnContext, useOwnList } from "./OwnPicker";
import { LinkPanel, LookPanel, PagePanel } from "./PagePanels";
import { RootContext } from "./RootContext";
import { BlockSettings } from "./Settings";
import { Controls, DRAWERS, PageList, Rail, Side, type Drawer } from "./Sides";
import { initState, reducer, type Action } from "./store";
import { TopBar, type SaveStatus } from "./TopBar";

const WIDE = "(min-width: 1024px)";
const onWide = (fn: () => void) => {
  const m = window.matchMedia(WIDE);
  m.addEventListener("change", fn);
  return () => m.removeEventListener("change", fn);
};
const PANEL = 320;
const NOTHING: Insets = { top: 0, right: 0, bottom: 0, left: 0 };

export function Editor({ initial, publishedAt, live, root: rootAtFirst, emails }: { initial: Funnel; publishedAt: string | null; live: Funnel | null; root: string; emails: EmailLine[] | null }) {
  const [root, setRoot] = useState(rootAtFirst);
  const [state, dispatch] = useReducer(reducer, initial, initState);
  const [view] = useState(() => new BoardView());
  const [device, setDevice] = useState<Device>("phone");
  const [unlocked, setUnlocked] = useState(false);
  const [drawer, setDrawer] = useState<Drawer | null>(null);
  const [pageOpen, setPageOpen] = useState(false);
  const [editing, setEditing] = useState(false); // on a phone, whether the block's panel is up
  const [adding, setAdding] = useState<{ at: Location & { stepId: string }; from: DOMRect } | null>(null);
  const wide = useSyncExternalStore(
    onWide,
    () => window.matchMedia(WIDE).matches,
    () => true,
  );
  const funnelId = initial.id;

  const { funnel } = state;
  const step = funnel.steps.find((s) => s.id === state.stepId) ?? funnel.steps[0];
  const selected = state.selectedId ? findBlock(step.blocks, state.selectedId) : null;
  const shown = useMemo(() => withVersion(funnel, state.version), [funnel, state.version]);
  const save = useAutosave(funnel, funnelId);

  // Checked as the artist edits, a beat behind the typing so it never slows it.
  const [own, loadOwn] = useOwnList();
  const calm = useDeferredValue(funnel);
  const issues = useMemo(() => checkFunnel(calm, undefined, own), [calm, own]);

  const showBlock = !!selected && (wide || editing);
  const showPage = !selected && pageOpen;
  const rightOpen = showBlock || showPage;
  const insets = useMemo<Insets>(() => {
    if (wide) return { ...NOTHING, left: drawer ? PANEL : 0, right: rightOpen ? PANEL : 0 };
    return drawer || rightOpen ? { ...NOTHING, bottom: Math.round((typeof window === "undefined" ? 670 : window.innerHeight - 130) * 0.58) } : NOTHING;
  }, [wide, drawer, rightOpen]);

  const openDrawer = (d: Drawer | null) => {
    setDrawer(d);
    if (!wide) {
      setEditing(false);
      setPageOpen(false);
    }
  };
  const openPage = useCallback(
    (stepId: string | null) => {
      if (stepId) dispatch({ type: "selectStep", stepId });
      setPageOpen(!!stepId);
      setEditing(false);
      if (!wide) setDrawer(null);
    },
    [wide],
  );

  // Anything that takes work away says so, and offers it back.
  const undoToast = useRef<{ id: string | number; funnel: Funnel | null } | null>(null);
  const undoable = useCallback((message: string) => {
    undoToast.current = { id: toast(message, { duration: 6000, action: { label: "Undo", onClick: () => dispatch({ type: "undo" }) } }), funnel: null };
  }, []);
  useEffect(() => {
    const t = undoToast.current;
    if (!t) return;
    if (!t.funnel) {
      t.funnel = funnel; // the change it's about
    } else if (t.funnel !== funnel) {
      // Something else has happened since, so its Undo would undo that instead.
      toast.dismiss(t.id);
      undoToast.current = null;
    }
  }, [funnel]);

  const deletePage = useCallback(
    (s: Step) => {
      dispatch({ type: "removeStep", stepId: s.id });
      undoable(`Deleted “${s.name}”`);
    },
    [undoable],
  );

  // From the check list: go to the block, with its settings open.
  const jumpTo = useCallback((issue: Issue) => {
    if (!issue.blockId) {
      dispatch({ type: "selectStep", stepId: issue.stepId });
      setPageOpen(true);
      return;
    }
    dispatch({ type: "select", id: issue.blockId, stepId: issue.stepId });
    dispatch({ type: "showVersion", version: issue.version ?? "a" });
    setEditing(true);
  }, []);

  const addBlock = (blockType: BlockType, to?: Location & { stepId: string }) => {
    if (to) {
      const { stepId, ...at } = to;
      dispatch({ type: "addBlock", blockType, stepId, at });
    } else dispatch({ type: "addBlock", blockType });
    setAdding(null);
    if (!wide) setDrawer(null);
  };

  useKeyboard(state.selectedId, dispatch, view, step.id, {
    onDelete: () => selected && undoable(`Deleted ${blockName(selected.type).toLowerCase()}`),
    onEscape: () => {
      if (state.selectedId) dispatch({ type: "select", id: null });
      else if (pageOpen) setPageOpen(false);
      else setDrawer(null);
    },
  });

  const dndId = useId();
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 6 } }));
  const { dragged, drop, onDragStart, onDragEnd, onDragCancel } = useDrag(view, funnel, dispatch);
  const DragIcon = dragged ? REGISTRY[dragged.type].icon : null;
  const hasLocks = useMemo(() => calm.steps.some((s) => allBlocks(s.blocks).some((b) => b.unlock?.when.length)), [calm]);
  const pickParent = useMemo(() => {
    const at = adding?.at;
    return at ? parentType(funnel.steps.find((s) => s.id === at.stepId)?.blocks ?? [], at) : null;
  }, [adding, funnel]);
  const onAdd = useCallback((at: Location & { stepId: string }, from: DOMRect) => setAdding({ at, from }), []);

  return (
    <RootContext.Provider value={root}>
      <OwnContext.Provider value={own}>
        <DndContext
          id={dndId}
          sensors={sensors}
          onDragStart={onDragStart}
          onDragEnd={onDragEnd}
          onDragCancel={onDragCancel}
          autoScroll={false}
          accessibility={{ screenReaderInstructions: { draggable: "Use the Move up and Move down buttons beside this, or Alt with the up and down arrows." } }}
        >
          <div data-app className="flex h-dvh flex-col overflow-hidden bg-background font-sans text-foreground">
            <TopBar state={state} calm={calm} issues={issues} dispatch={dispatch} save={save} initialPublishedAt={publishedAt} initialLive={live} onJump={jumpTo} onUndoable={undoable} onRoot={setRoot} onSender={loadOwn} />
            <div className="flex min-h-0 flex-1 flex-col-reverse lg:flex-row">
              <Rail
                open={drawer}
                onOpen={openDrawer}
                funnelId={funnelId}
                canEdit={!!selected}
                editing={showBlock}
                onEdit={() => {
                  setDrawer(null);
                  setEditing(!editing);
                }}
              />
              <main className="relative min-h-0 min-w-0 flex-1 overflow-hidden">
                <h1 className="sr-only">{funnel.name}</h1>
                <Board
                  view={view}
                  funnel={shown}
                  stepId={step.id}
                  selectedId={state.selectedId}
                  pageOpen={pageOpen}
                  device={device}
                  previewUnlocked={unlocked}
                  insets={insets}
                  issues={issues}
                  emails={emails}
                  drop={drop}
                  dragging={!!dragged}
                  picking={!!adding}
                  dispatch={dispatch}
                  onAdd={onAdd}
                  onPage={openPage}
                  onDeleted={undoable}
                />
                <Side key={drawer} side="left" open={!!drawer} title={drawer ? DRAWERS[drawer].title : ""} onClose={() => setDrawer(null)}>
                  {drawer === "add" && <AddPanel onAdd={(t) => addBlock(t)} />}
                  {drawer === "pages" && <PageList funnel={funnel} stepId={step.id} dispatch={dispatch} onPick={openPage} onDelete={deletePage} />}
                  {drawer === "look" && <LookPanel funnel={funnel} dispatch={dispatch} />}
                  {drawer === "link" && <LinkPanel funnel={funnel} dispatch={dispatch} />}
                </Side>
                <Side
                  side="right"
                  open={rightOpen}
                  title={showBlock && selected ? blockName(selected.type) : "Page"}
                  icon={showBlock && selected ? REGISTRY[selected.type]?.icon : FileText}
                  onClose={() => {
                    setPageOpen(false);
                    setEditing(false);
                    if (wide) dispatch({ type: "select", id: null });
                  }}
                >
                  {showBlock && selected ? (
                    <BlockSettings key={selected.id} funnel={funnel} step={step} block={selected} version={state.version} dispatch={dispatch} />
                  ) : (
                    <PagePanel key={step.id} funnel={funnel} step={step} dispatch={dispatch} onDelete={deletePage} />
                  )}
                </Side>
                {(wide || (!drawer && !rightOpen)) && <Controls view={view} insets={insets} device={device} setDevice={setDevice} hasLocks={hasLocks} unlocked={unlocked} setUnlocked={setUnlocked} />}
              </main>
            </div>
          </div>
          <BlockPicker at={adding?.from ?? null} parentType={pickParent} onPick={(t) => adding && addBlock(t, adding.at)} onClose={() => setAdding(null)} />
          <DragOverlay dropAnimation={null} style={{ pointerEvents: "none", width: "auto", height: "auto" }}>
            {dragged && DragIcon && (
              <span className="flex h-10 w-max items-center gap-2 rounded-lg bg-select px-3.5 text-sm font-medium text-background shadow-2xl">
                <DragIcon className="size-4" aria-hidden /> {blockName(dragged.type)}
              </span>
            )}
          </DragOverlay>
          <Toaster position="bottom-center" offset={72} />
        </DndContext>
      </OwnContext.Provider>
    </RootContext.Provider>
  );
}

// ---------- saving ------------------------------------------------------------------
// To the database, one save at a time. Every edit also goes to open preview tabs
// straight away.

function useAutosave(funnel: Funnel, funnelId: string): SaveStatus {
  const [save, setSave] = useState<SaveStatus>({ kind: "saved" });
  const seen = useRef(funnel); // the funnel as last saved or queued: unchanged means nothing to save
  const latest = useRef(funnel);
  const busy = useRef(false);
  const again = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const flush = useCallback(async () => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    if (busy.current) {
      again.current = true;
      return;
    }
    busy.current = true;
    setSave({ kind: "saving" });
    // Edits made while a save was running get saved straight after it.
    let res: Awaited<ReturnType<typeof saveDraft>>;
    try {
      do {
        again.current = false;
        res = await saveDraft(funnelId, latest.current);
      } while (again.current);
    } catch {
      // Network drop or server error: say so, and let the next edit try again.
      res = { ok: false, error: "Couldn't save. Check your connection; it'll try again when you next make a change." };
    } finally {
      busy.current = false;
    }
    setSave(res.ok ? { kind: "saved" } : { kind: "error", message: res.error });
  }, [funnelId]);

  useEffect(() => {
    if (funnel === seen.current) return;
    seen.current = funnel;
    latest.current = funnel;
    const ch = draftChannel(funnelId);
    ch?.postMessage(funnel);
    ch?.close();
    setSave({ kind: "saving" });
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(flush, 800);
  }, [funnel, funnelId, flush]);

  // Warn before leaving with changes that haven't reached the database.
  useEffect(() => {
    const onLeave = (e: BeforeUnloadEvent) => {
      if (save.kind !== "saved") e.preventDefault();
    };
    window.addEventListener("beforeunload", onLeave);
    return () => window.removeEventListener("beforeunload", onLeave);
  }, [save.kind]);

  return save;
}

// ---------- keyboard ------------------------------------------------------------------
// Never while typing in a field, or with a dialog or menu open.

function useKeyboard(selectedId: string | null, dispatch: Dispatch<Action>, view: BoardView, stepId: string, on: { onDelete: () => void; onEscape: () => void }) {
  const latest = useRef(on);
  useEffect(() => {
    latest.current = on;
  });
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement;
      if (el.closest("input, textarea, select, [contenteditable], [role=menu]") || document.querySelector("dialog[open], [role=dialog]")) return;
      const key = e.key.toLowerCase();
      const act = (fn: () => void) => {
        e.preventDefault();
        fn();
      };
      if (e.ctrlKey || e.metaKey) {
        if (key === "z") act(() => dispatch({ type: e.shiftKey ? "redo" : "undo" }));
        else if (key === "y") act(() => dispatch({ type: "redo" }));
        else if (key === "d" && selectedId) act(() => dispatch({ type: "duplicate", id: selectedId }));
        return;
      }
      if (e.altKey) {
        if (selectedId && (key === "arrowup" || key === "arrowdown")) act(() => dispatch({ type: "nudge", id: selectedId, dir: key === "arrowup" ? -1 : 1 }));
        return;
      }
      if (e.shiftKey && e.code === "Digit1") return act(() => view.overview(view.all));
      if (e.shiftKey && e.code === "Digit2") {
        const page = view.frame(stepId);
        return act(() => page && view.page(page));
      }
      if (e.shiftKey && e.code === "Digit0") return act(() => view.zoomTo(1));
      if (key === "+" || key === "=") return act(() => view.zoomTo(view.at.z * 1.3));
      if (key === "-") return act(() => view.zoomTo(view.at.z / 1.3));
      if ((key === "delete" || key === "backspace") && selectedId)
        return act(() => {
          dispatch({ type: "remove", id: selectedId });
          latest.current.onDelete();
        });
      if (key === "escape") latest.current.onEscape();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [selectedId, dispatch, view, stepId]);
}
