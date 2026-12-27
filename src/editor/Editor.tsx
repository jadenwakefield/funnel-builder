"use client";

// The editor: steps and blocks on the left, the page in the middle, settings
// on the right. On a phone the side panels open as sheets from the bottom bar.

import { funnelUrl, withoutHttp } from "@/lib/site";
import {
  ArrowDown,
  ChevronLeft,
  ArrowUp,
  CircleCheck,
  Eye,
  ExternalLink,
  History,
  LayoutList,
  Lock,
  Mail,
  Monitor,
  Plus,
  Redo2,
  RotateCcw,
  Settings2,
  Smartphone,
  Tablet,
  Trash2,
  TriangleAlert,
  Undo2,
  Unlock,
  X,
} from "lucide-react";
import Link from "next/link";
import { useCallback, useContext, useDeferredValue, useEffect, useMemo, useReducer, useRef, useState, useTransition, type Dispatch, type ReactNode } from "react";
import { publishFunnel, saveDraft } from "@/app/actions/funnels";
import { BLOCKS, blockName } from "@/blocks/registry";
import { settleTest, withVersion } from "@/lib/abtest";
import { checkFunnel, type Issue } from "@/lib/checks";
import type { BlockType, Funnel } from "@/lib/types";
import { findBlock, type ListRef } from "@/lib/tree";
import { describeChanges } from "@/lib/versions";
import { Canvas, type Device } from "./Canvas";
import { Settings } from "./Settings";
import { draftChannel } from "./channel";
import { HistoryDialog } from "./HistoryDialog";
import { OwnContext, useOwnList } from "./OwnPicker";
import { RootContext } from "./RootContext";
import { PublishDialog, type PublishView } from "./PublishDialog";
import { initState, reducer, starterFunnel, type Action, type EditorState } from "./store";

export type SaveStatus = { kind: "saved" } | { kind: "saving" } | { kind: "error"; message: string };

export function Editor({ initial, publishedAt, live, root }: { initial: Funnel; publishedAt: string | null; live: Funnel | null; root: string }) {
  const [state, dispatch] = useReducer(reducer, initial, initState);
  const [device, setDevice] = useState<Device>("phone");
  const [previewUnlocked, setPreviewUnlocked] = useState(false);
  const [insertTarget, setInsertTarget] = useState<ListRef | null>(null);
  const [sheet, setSheet] = useState<"left" | "right" | null>(null);
  const [save, setSave] = useState<SaveStatus>({ kind: "saved" });
  const funnelId = initial.id;

  const { funnel } = state;
  const step = funnel.steps.find((s) => s.id === state.stepId) ?? funnel.steps[0];
  const selected = state.selectedId ? findBlock(step.blocks, state.selectedId) : null;

  // Autosave to the database, one save at a time. Every edit also goes to
  // open preview tabs straight away.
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

  // From the publish checklist: open the page, select the block, bring it into view.
  const shown = useMemo(() => withVersion(funnel, state.version), [funnel, state.version]);
  const jumpTo = useCallback((issue: Issue) => {
    dispatch({ type: "selectStep", stepId: issue.stepId });
    if (!issue.blockId) return;
    dispatch({ type: "select", id: issue.blockId });
    dispatch({ type: "showVersion", version: issue.version ?? "a" });
    setSheet("right");
    setTimeout(() => document.getElementById(`fb-${issue.blockId}`)?.scrollIntoView({ behavior: "smooth", block: "center" }), 60);
  }, []);

  // Keyboard: undo/redo, delete, escape. Not while typing in a field.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement;
      if (el.closest("input, textarea, select, [contenteditable]")) return;
      const mod = e.ctrlKey || e.metaKey;
      if (mod && e.key.toLowerCase() === "z") {
        e.preventDefault();
        dispatch({ type: e.shiftKey ? "redo" : "undo" });
      } else if (mod && e.key.toLowerCase() === "y") {
        e.preventDefault();
        dispatch({ type: "redo" });
      } else if ((e.key === "Delete" || e.key === "Backspace") && state.selectedId) {
        e.preventDefault();
        dispatch({ type: "remove", id: state.selectedId });
      } else if (e.key === "Escape") {
        dispatch({ type: "select", id: null });
        setInsertTarget(null);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [state.selectedId]);

  const own = useOwnList();
  const addBlock = useCallback(
    (blockType: BlockType) => {
      dispatch({ type: "addBlock", blockType, at: insertTarget ? { ...insertTarget, index: Number.MAX_SAFE_INTEGER } : undefined });
      setInsertTarget(null);
      setSheet(null);
    },
    [insertTarget],
  );

  return (
    <RootContext.Provider value={root}>
    <OwnContext.Provider value={own}>
    <div className="flex h-dvh flex-col bg-zinc-100 font-sans text-zinc-900">
      <TopBar
        state={state}
        dispatch={dispatch}
        save={save}
        funnelId={funnelId}
        initialPublishedAt={publishedAt}
        initialLive={live}
        device={device}
        setDevice={setDevice}
        previewUnlocked={previewUnlocked}
        setPreviewUnlocked={setPreviewUnlocked}
        stepId={step.id}
        onJump={jumpTo}
      />

      <div className="relative flex min-h-0 flex-1">
        <Panel side="left" open={sheet === "left"} onClose={() => setSheet(null)} title="Pages and blocks">
          <StepsList state={state} dispatch={dispatch} onPick={() => setSheet(null)} />
          <Palette onAdd={addBlock} targeted={insertTarget !== null} />
        </Panel>

        <main className="min-w-0 flex-1 overflow-y-auto pb-20 lg:pb-0">
          <Canvas
            funnel={shown}
            step={shown.steps.find((s) => s.id === step.id) ?? step}
            selectedId={state.selectedId}
            device={device}
            previewUnlocked={previewUnlocked}
            insertTarget={insertTarget}
            setInsertTarget={setInsertTarget}
            dispatch={dispatch}
          />
        </main>

        <Panel side="right" open={sheet === "right"} onClose={() => setSheet(null)} title={selected ? "Block settings" : "Page settings"}>
          <Settings key={selected?.id ?? "page"} funnel={funnel} step={step} block={selected} version={state.version} dispatch={dispatch} />
        </Panel>
      </div>

      {/* Phone: bottom bar opens the side panels as sheets. */}
      <nav className="fixed inset-x-0 bottom-0 z-30 grid grid-cols-2 gap-2 border-t border-zinc-200 bg-white p-2 lg:hidden">
        <button type="button" onClick={() => setSheet("left")} className="flex items-center justify-center gap-2 rounded-md bg-zinc-100 py-3 text-sm font-semibold">
          <LayoutList className="size-4" /> Pages and blocks
        </button>
        <button type="button" onClick={() => setSheet("right")} className="flex items-center justify-center gap-2 rounded-md bg-zinc-100 py-3 text-sm font-semibold">
          <Settings2 className="size-4" /> {selected ? "Edit block" : "Page settings"}
        </button>
      </nav>
    </div>
    </OwnContext.Provider>
    </RootContext.Provider>
  );
}

// ---------- top bar ---------------------------------------------------------------

function TopBar({
  state,
  dispatch,
  save,
  funnelId,
  initialPublishedAt,
  initialLive,
  device,
  setDevice,
  previewUnlocked,
  setPreviewUnlocked,
  stepId,
  onJump,
}: {
  state: EditorState;
  dispatch: Dispatch<Action>;
  save: SaveStatus;
  funnelId: string;
  initialPublishedAt: string | null;
  initialLive: Funnel | null;
  device: Device;
  setDevice: (d: Device) => void;
  previewUnlocked: boolean;
  setPreviewUnlocked: (v: boolean) => void;
  stepId: string;
  onJump: (issue: Issue) => void;
}) {
  const devices: { id: Device; label: string; icon: typeof Smartphone }[] = [
    { id: "phone", label: "Phone", icon: Smartphone },
    { id: "tablet", label: "Tablet", icon: Tablet },
    { id: "desktop", label: "Desktop", icon: Monitor },
  ];
  const iconBtn = "rounded-md p-2 text-zinc-600 hover:bg-zinc-100 disabled:opacity-30 disabled:hover:bg-transparent";
  const [publishing, startPublish] = useTransition();
  const [published, setPublished] = useState<{ at: string | null; slug: string; error?: string }>({ at: initialPublishedAt, slug: state.funnel.slug });
  const [view, setView] = useState<PublishView | null>(null);
  // Checked as the artist edits, a beat behind the typing so it never slows it.
  const checking = useDeferredValue(state.funnel);
  const own = useContext(OwnContext);
  const link = funnelUrl(useContext(RootContext), state.funnel.slug);
  const issues = useMemo(() => checkFunnel(checking, undefined, own), [checking, own]);
  const toFix = issues.filter((i) => i.level === "fix").length;
  const [live, setLive] = useState(initialLive);
  const upToDate = useMemo(() => !!live && describeChanges(live, checking, blockName).length === 0, [live, checking]);
  const [showHistory, setShowHistory] = useState(false);
  const publish = () =>
    startPublish(async () => {
      const sent = settleTest(state.funnel, live);
      try {
        const res = await publishFunnel(funnelId, sent);
        if (res.ok) setLive(sent);
        setPublished(res.ok ? { at: res.publishedAt, slug: res.slug } : { ...published, error: res.error });
        setView(res.ok ? { kind: "live", slug: res.slug } : null);
      } catch {
        setPublished({ ...published, error: "Couldn't publish. Check your connection and try again." });
        setView(null);
      }
    });
  return (
    <header className="flex flex-wrap items-center gap-x-3 gap-y-2 border-b border-zinc-200 bg-white px-3 py-2">
      <Link href="/" className={iconBtn} title="Your funnels" aria-label="Your funnels">
        <ChevronLeft className="size-4" />
      </Link>
      <input
        aria-label="Funnel name"
        value={state.funnel.name}
        onChange={(e) => dispatch({ type: "updateFunnel", patch: { name: e.target.value } })}
        className="w-40 min-w-0 rounded-md px-2 py-1.5 text-sm font-semibold hover:bg-zinc-100 focus:bg-white focus:ring-2 focus:ring-blue-500/30 focus:outline-none sm:w-56"
      />
      <span className={`text-xs ${save.kind === "error" ? "text-red-700" : "text-zinc-500"}`} aria-live="polite">
        {save.kind === "saved" ? "Saved" : save.kind === "saving" ? "Saving…" : save.message}
      </span>
      {published.error ? (
        <span className="text-xs text-red-700" role="alert">
          {published.error}
        </span>
      ) : (
        published.at && (
          // The live link follows the funnel's address as soon as it's saved.
          <a href={link} target="_blank" rel="noopener" className="text-xs text-green-800 hover:underline">
            Live at {withoutHttp(link)}
          </a>
        )
      )}

      <div className="ml-auto flex max-w-full items-center gap-1 whitespace-nowrap">
        <button type="button" className={iconBtn} title="Undo (Ctrl+Z)" aria-label="Undo" disabled={!state.past.length} onClick={() => dispatch({ type: "undo" })}>
          <Undo2 className="size-4" />
        </button>
        <button type="button" className={iconBtn} title="Redo (Ctrl+Shift+Z)" aria-label="Redo" disabled={!state.future.length} onClick={() => dispatch({ type: "redo" })}>
          <Redo2 className="size-4" />
        </button>

        <div className="mx-1 hidden gap-0.5 rounded-md bg-zinc-100 p-0.5 sm:flex" role="group" aria-label="Screen size">
          {devices.map((d) => (
            <button
              key={d.id}
              type="button"
              title={d.label}
              aria-label={d.label}
              aria-pressed={device === d.id}
              onClick={() => setDevice(d.id)}
              className={`rounded p-1.5 ${device === d.id ? "bg-white text-zinc-900 shadow-sm" : "text-zinc-500 hover:text-zinc-900"}`}
            >
              <d.icon className="size-4" />
            </button>
          ))}
        </div>

        <button
          type="button"
          onClick={() => setPreviewUnlocked(!previewUnlocked)}
          aria-pressed={previewUnlocked}
          title="Show locked blocks as they look once unlocked"
          className={`flex items-center gap-1.5 rounded-md px-2 py-1.5 text-xs font-medium ${previewUnlocked ? "bg-amber-100 text-amber-900" : "text-zinc-600 hover:bg-zinc-100"}`}
        >
          {previewUnlocked ? <Unlock className="size-4" /> : <Lock className="size-4" />}
          <span className="hidden md:inline">{previewUnlocked ? "Showing unlocked" : "Showing locked"}</span>
        </button>

        <button
          type="button"
          title="Start again with the example funnel"
          aria-label="Start again"
          className={`${iconBtn} hidden sm:block`}
          onClick={() => {
            if (window.confirm("Start again with the example funnel? This replaces every page of this draft. The live funnel stays as it is until you publish, and Undo brings your draft back.")) {
              const { id, name, slug } = state.funnel;
              dispatch({ type: "replace", funnel: { ...starterFunnel(), id, name, slug } });
            }
          }}
        >
          <RotateCcw className="size-4" />
        </button>
        {published.at && (
          <button type="button" title="Versions: see or bring back an earlier one" aria-label="Versions" className={iconBtn} onClick={() => setShowHistory(true)}>
            <History className="size-4" />
          </button>
        )}
        {showHistory && (
          <HistoryDialog
            draft={state.funnel}
            onClose={() => setShowHistory(false)}
            onRestore={(old) => {
              // The funnel keeps its own id and web address.
              const { id, slug } = state.funnel;
              dispatch({ type: "replace", funnel: { ...old, id, slug } });
              setShowHistory(false);
            }}
          />
        )}

        <Link
          href={`/edit/${funnelId}/emails`}
          aria-label="Emails"
          title="The emails fans get after they join this funnel"
          className="flex items-center gap-1.5 rounded-md border border-zinc-300 px-2.5 py-1.5 text-sm font-medium hover:bg-zinc-50 sm:px-3"
        >
          <Mail className="size-4" /> <span className="hidden sm:inline">Emails</span>
        </Link>
        <a
          href={`/edit/${funnelId}/preview/${stepId}`}
          target="_blank"
          rel="noopener"
          aria-label="Preview"
          className="flex items-center gap-1.5 rounded-md border border-zinc-300 px-2.5 py-1.5 text-sm font-medium hover:bg-zinc-50 sm:px-3"
        >
          <Eye className="size-4" /> <span className="hidden sm:inline">Preview</span>
          <ExternalLink className="hidden size-3 text-zinc-400 sm:block" />
        </a>
        <button
          type="button"
          onClick={() => setView({ kind: "check", thenPublish: false })}
          title="What to check before you go live"
          className={`flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-sm font-medium ${toFix ? "bg-amber-100 text-amber-900 hover:bg-amber-200" : "text-green-800 hover:bg-green-50"}`}
        >
          {toFix ? <TriangleAlert className="size-4" aria-hidden /> : <CircleCheck className="size-4" aria-hidden />}
          {toFix ? `${toFix} to fix` : "Ready"}
        </button>
        <button
          type="button"
          disabled={publishing || upToDate}
          onClick={() => (checkFunnel(state.funnel, undefined, own).some((i) => i.level === "fix") ? setView({ kind: "check", thenPublish: true }) : publish())}
          title={upToDate ? "Fans already see this version" : "Put this draft live at its web address"}
          className={`rounded-md px-3 py-1.5 text-sm font-semibold ${upToDate && !publishing ? "bg-zinc-100 text-zinc-600" : "bg-blue-600 text-white disabled:opacity-60"}`}
        >
          {publishing ? "Publishing…" : upToDate ? "Published" : <>Publish{published.at && <span className="hidden sm:inline"> changes</span>}</>}
        </button>
        <PublishDialog
          view={view}
          issues={issues}
          funnel={state.funnel}
          publishing={publishing}
          onClose={() => setView(null)}
          onPublish={publish}
          onJump={(issue) => {
            setView(null);
            onJump(issue);
          }}
        />
      </div>
    </header>
  );
}

// ---------- side panels --------------------------------------------------------

function Panel({ side, open, onClose, title, children }: { side: "left" | "right"; open: boolean; onClose: () => void; title: string; children: ReactNode }) {
  return (
    <>
      {open && <div className="fixed inset-0 z-40 bg-black/30 lg:hidden" onClick={onClose} aria-hidden />}
      <aside
        className={`${open ? "fixed inset-x-0 bottom-0 z-50 flex max-h-[80dvh] rounded-t-2xl shadow-2xl" : "hidden"} flex-col border-zinc-200 bg-white lg:static lg:z-auto lg:flex lg:max-h-none lg:w-72 lg:shrink-0 lg:rounded-none lg:shadow-none xl:w-80 ${
          side === "left" ? "lg:border-r" : "lg:border-l"
        }`}
        aria-label={title}
      >
        <div className="flex items-center justify-between border-b border-zinc-200 px-4 py-3 lg:hidden">
          <span className="text-sm font-bold">{title}</span>
          <button type="button" onClick={onClose} aria-label="Close" className="rounded p-1 hover:bg-zinc-100">
            <X className="size-5" />
          </button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto p-4">{children}</div>
      </aside>
    </>
  );
}

function StepsList({ state, dispatch, onPick }: { state: EditorState; dispatch: Dispatch<Action>; onPick: () => void }) {
  const steps = state.funnel.steps;
  return (
    <section className="mb-6">
      <h2 className="mb-2 text-xs font-bold tracking-wide text-zinc-500 uppercase">Pages in this funnel</h2>
      <ol className="space-y-1">
        {steps.map((s, i) => {
          const active = s.id === state.stepId;
          return (
            <li key={s.id} className={`group flex items-center gap-1 rounded-md ${active ? "bg-blue-50 ring-1 ring-blue-200" : "hover:bg-zinc-100"}`}>
              <button
                type="button"
                onClick={() => {
                  dispatch({ type: "selectStep", stepId: s.id });
                  onPick();
                }}
                className="flex min-w-0 flex-1 items-center gap-2 px-2 py-2 text-left text-sm"
                aria-current={active ? "page" : undefined}
              >
                <span className={`grid size-5 shrink-0 place-items-center rounded-full text-[11px] font-bold ${active ? "bg-blue-600 text-white" : "bg-zinc-200 text-zinc-600"}`}>
                  {i + 1}
                </span>
                <span className="truncate font-medium">{s.name}</span>
              </button>
              <div className={`flex shrink-0 pr-1 ${active ? "" : "opacity-0 group-hover:opacity-100 focus-within:opacity-100"}`}>
                <button type="button" aria-label={`Move ${s.name} up`} disabled={i === 0} onClick={() => dispatch({ type: "moveStep", stepId: s.id, dir: -1 })} className="rounded p-1 text-zinc-500 hover:bg-zinc-200 disabled:opacity-30">
                  <ArrowUp className="size-3.5" />
                </button>
                <button type="button" aria-label={`Move ${s.name} down`} disabled={i === steps.length - 1} onClick={() => dispatch({ type: "moveStep", stepId: s.id, dir: 1 })} className="rounded p-1 text-zinc-500 hover:bg-zinc-200 disabled:opacity-30">
                  <ArrowDown className="size-3.5" />
                </button>
                <button type="button" aria-label={`Delete ${s.name}`} disabled={steps.length <= 1} onClick={() => dispatch({ type: "removeStep", stepId: s.id })} className="rounded p-1 text-zinc-500 hover:bg-zinc-200 disabled:opacity-30">
                  <Trash2 className="size-3.5" />
                </button>
              </div>
            </li>
          );
        })}
      </ol>
      <button type="button" onClick={() => dispatch({ type: "addStep" })} className="mt-2 flex items-center gap-1.5 px-2 text-sm font-semibold text-blue-600 hover:text-blue-700">
        <Plus className="size-4" /> Add a page
      </button>
    </section>
  );
}

function Palette({ onAdd, targeted }: { onAdd: (type: BlockType) => void; targeted: boolean }) {
  const groups = ["Content", "Media", "Action", "Layout"] as const;
  return (
    <section>
      <h2 className="mb-1 text-xs font-bold tracking-wide text-zinc-500 uppercase">Add a block</h2>
      <p className="mb-3 text-xs text-zinc-500">{targeted ? "Adds to the spot you picked." : "Adds under the selected block."}</p>
      {groups.map((g) => (
        <div key={g} className="mb-3">
          <h3 className="mb-1.5 text-[11px] font-semibold text-zinc-400">{g}</h3>
          <div className="grid grid-cols-2 gap-1.5">
            {BLOCKS.filter((b) => b.group === g).map((b) => (
              <button
                key={b.type}
                type="button"
                onClick={() => onAdd(b.type)}
                className="flex items-center gap-1.5 rounded-md border border-zinc-200 bg-white px-2 py-2 text-left text-[13px] font-medium hover:border-blue-400 hover:bg-blue-50"
              >
                <b.icon className="size-4 shrink-0 text-zinc-500" />
                <span className="truncate">{b.label}</span>
              </button>
            ))}
          </div>
        </div>
      ))}
    </section>
  );
}
