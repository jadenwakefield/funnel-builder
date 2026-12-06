"use client";

// The editor: steps and blocks on the left, the page in the middle, settings
// on the right. On a phone the side panels open as sheets from the bottom bar.

import {
  ArrowDown,
  ArrowUp,
  Eye,
  ExternalLink,
  LayoutList,
  Lock,
  Monitor,
  Plus,
  Redo2,
  RotateCcw,
  Settings2,
  Smartphone,
  Tablet,
  Trash2,
  Undo2,
  Unlock,
  X,
} from "lucide-react";
import { useCallback, useEffect, useReducer, useState, type Dispatch, type ReactNode } from "react";
import { BLOCKS } from "@/blocks/registry";
import type { BlockType, Funnel } from "@/lib/types";
import { findBlock, type ListRef } from "@/lib/tree";
import { Canvas, type Device } from "./Canvas";
import { Settings } from "./Settings";
import { initState, loadFunnel, reducer, saveFunnel, starterFunnel, type Action, type EditorState } from "./store";

export function Editor() {
  // localStorage only exists in the browser, so load after the first render.
  const [initial, setInitial] = useState<Funnel | null>(null);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- loading from localStorage on the client
    setInitial(loadFunnel());
  }, []);
  if (!initial) return <div className="grid h-dvh place-items-center text-sm text-zinc-500">Loading the editor…</div>;
  return <EditorInner initial={initial} />;
}

function EditorInner({ initial }: { initial: Funnel }) {
  const [state, dispatch] = useReducer(reducer, initial, initState);
  const [device, setDevice] = useState<Device>("phone");
  const [previewUnlocked, setPreviewUnlocked] = useState(false);
  const [insertTarget, setInsertTarget] = useState<ListRef | null>(null);
  const [sheet, setSheet] = useState<"left" | "right" | null>(null);
  const [saved, setSaved] = useState(true);

  const { funnel } = state;
  const step = funnel.steps.find((s) => s.id === state.stepId) ?? funnel.steps[0];
  const selected = state.selectedId ? findBlock(step.blocks, state.selectedId) : null;

  // Autosave (this browser only until the database arrives in version 1b).
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- show "Saving…" until the debounce fires
    setSaved(false);
    const t = setTimeout(() => {
      saveFunnel(funnel);
      setSaved(true);
    }, 400);
    return () => clearTimeout(t);
  }, [funnel]);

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

  const addBlock = useCallback(
    (blockType: BlockType) => {
      dispatch({ type: "addBlock", blockType, at: insertTarget ? { ...insertTarget, index: Number.MAX_SAFE_INTEGER } : undefined });
      setInsertTarget(null);
      setSheet(null);
    },
    [insertTarget],
  );

  return (
    <div className="flex h-dvh flex-col bg-zinc-100 font-sans text-zinc-900">
      <TopBar
        state={state}
        dispatch={dispatch}
        saved={saved}
        device={device}
        setDevice={setDevice}
        previewUnlocked={previewUnlocked}
        setPreviewUnlocked={setPreviewUnlocked}
        stepId={step.id}
      />

      <div className="relative flex min-h-0 flex-1">
        <Panel side="left" open={sheet === "left"} onClose={() => setSheet(null)} title="Pages and blocks">
          <StepsList state={state} dispatch={dispatch} onPick={() => setSheet(null)} />
          <Palette onAdd={addBlock} targeted={insertTarget !== null} />
        </Panel>

        <main className="min-w-0 flex-1 overflow-y-auto pb-20 lg:pb-0">
          <Canvas
            funnel={funnel}
            step={step}
            selectedId={state.selectedId}
            device={device}
            previewUnlocked={previewUnlocked}
            insertTarget={insertTarget}
            setInsertTarget={setInsertTarget}
            dispatch={dispatch}
          />
        </main>

        <Panel side="right" open={sheet === "right"} onClose={() => setSheet(null)} title={selected ? "Block settings" : "Page settings"}>
          <Settings key={selected?.id ?? "page"} funnel={funnel} step={step} block={selected} dispatch={dispatch} />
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
  );
}

// ---------- top bar ---------------------------------------------------------------

function TopBar({
  state,
  dispatch,
  saved,
  device,
  setDevice,
  previewUnlocked,
  setPreviewUnlocked,
  stepId,
}: {
  state: EditorState;
  dispatch: Dispatch<Action>;
  saved: boolean;
  device: Device;
  setDevice: (d: Device) => void;
  previewUnlocked: boolean;
  setPreviewUnlocked: (v: boolean) => void;
  stepId: string;
}) {
  const devices: { id: Device; label: string; icon: typeof Smartphone }[] = [
    { id: "phone", label: "Phone", icon: Smartphone },
    { id: "tablet", label: "Tablet", icon: Tablet },
    { id: "desktop", label: "Desktop", icon: Monitor },
  ];
  const iconBtn = "rounded-md p-2 text-zinc-600 hover:bg-zinc-100 disabled:opacity-30 disabled:hover:bg-transparent";
  return (
    <header className="flex flex-wrap items-center gap-x-3 gap-y-2 border-b border-zinc-200 bg-white px-3 py-2">
      <input
        aria-label="Funnel name"
        value={state.funnel.name}
        onChange={(e) => dispatch({ type: "updateFunnel", patch: { name: e.target.value } })}
        className="w-40 min-w-0 rounded-md px-2 py-1.5 text-sm font-semibold hover:bg-zinc-100 focus:bg-white focus:ring-2 focus:ring-blue-500/30 focus:outline-none sm:w-56"
      />
      <span className="text-xs text-zinc-500" aria-live="polite">
        {saved ? "Saved in this browser" : "Saving…"}
      </span>

      <div className="ml-auto flex items-center gap-1">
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
          className={iconBtn}
          onClick={() => {
            if (window.confirm("Start again with the example funnel? This replaces everything you've built in this browser.")) {
              dispatch({ type: "replace", funnel: starterFunnel() });
            }
          }}
        >
          <RotateCcw className="size-4" />
        </button>

        <a
          href={`/preview/${stepId}`}
          target="_blank"
          rel="noopener"
          className="flex items-center gap-1.5 rounded-md border border-zinc-300 px-3 py-1.5 text-sm font-medium hover:bg-zinc-50"
        >
          <Eye className="size-4" /> Preview
          <ExternalLink className="size-3 text-zinc-400" />
        </a>
        <button
          type="button"
          disabled
          title="Publishing comes with the database (version 1b)"
          className="rounded-md bg-blue-600 px-3 py-1.5 text-sm font-semibold text-white disabled:opacity-40"
        >
          Publish
        </button>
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
                className="flex items-center gap-2 rounded-md border border-zinc-200 bg-white px-2.5 py-2 text-left text-sm font-medium hover:border-blue-400 hover:bg-blue-50"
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
