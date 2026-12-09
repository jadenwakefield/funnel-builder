"use client";

// What a page knows while a visitor is on it: how long they've been here, how
// long each song/video has played, what they've clicked, whether they've
// joined. Blocks read this to work out locks (SPEC section 4).
// The editor uses the same context in "editor" mode, where nothing ticks.

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import type { Block, Funnel, Step, Trigger } from "@/lib/types";

export type RuntimeState = {
  startedAt: number;
  now: number;
  listened: Record<string, number>; // exact seconds played (our players / service APIs)
  lastListenAt: Record<string, number>; // when each player last reported playing (for "playing" vs "paused")
  listenStartedAt: Record<string, number>; // approximate: first tap on an embed we can't read
  clicked: Record<string, true>;
  joined: boolean;
  ended: Record<string, true>;
};

export type Runtime = {
  mode: "editor" | "live";
  // Live mode only: true on the artist's draft preview, false on the public page.
  isPreview: boolean;
  previewUnlocked: boolean;
  funnel: Funnel;
  step: Step;
  state: RuntimeState;
  openFormId: string | null;
  addListened: (blockId: string, seconds: number) => void;
  startApproxListen: (blockId: string) => void;
  click: (blockId: string) => void;
  join: () => void;
  endCountdown: (blockId: string) => void;
  openForm: (blockId: string | null) => void;
  goToStep: (stepId: string) => void;
  nextStep: () => void;
};

const Ctx = createContext<Runtime | null>(null);

export function useRuntime(): Runtime {
  const rt = useContext(Ctx);
  if (!rt) throw new Error("useRuntime must be used inside a RuntimeProvider");
  return rt;
}

const noop = () => {};
const EMPTY_STATE: RuntimeState = {
  startedAt: 0,
  now: 0,
  listened: {},
  lastListenAt: {},
  listenStartedAt: {},
  clicked: {},
  joined: false,
  ended: {},
};

export function EditorRuntime({
  funnel,
  step,
  previewUnlocked,
  children,
}: {
  funnel: Funnel;
  step: Step;
  previewUnlocked: boolean;
  children: ReactNode;
}) {
  const value = useMemo<Runtime>(
    () => ({
      mode: "editor",
      isPreview: true,
      previewUnlocked,
      funnel,
      step,
      state: EMPTY_STATE,
      openFormId: null,
      addListened: noop,
      startApproxListen: noop,
      click: noop,
      join: noop,
      endCountdown: noop,
      openForm: noop,
      goToStep: noop,
      nextStep: noop,
    }),
    [funnel, step, previewUnlocked],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function LiveRuntime({
  funnel,
  step,
  onGoToStep,
  isPreview,
  children,
}: {
  funnel: Funnel;
  step: Step;
  onGoToStep: (stepId: string) => void;
  isPreview: boolean;
  children: ReactNode;
}) {
  const joinedKey = `fb:joined:${funnel.id}`;
  const [state, setState] = useState<RuntimeState>(EMPTY_STATE);
  const [openFormId, setOpenFormId] = useState<string | null>(null);
  const stepRef = useRef(step);
  useEffect(() => {
    stepRef.current = step;
  }, [step]);

  // Start the clock on the client (not during server render) and tick.
  // A new step starts a new page: timers and listening reset, "joined" stays.
  useEffect(() => {
    const start = Date.now();
    const joined = sessionStorage.getItem(joinedKey) === "1";
    // eslint-disable-next-line react-hooks/set-state-in-effect -- the clock must start on the client
    setState({ ...EMPTY_STATE, startedAt: start, now: start, joined });
    const t = setInterval(() => setState((s) => ({ ...s, now: Date.now() })), 250);
    return () => clearInterval(t);
  }, [joinedKey, step.id]);

  const addListened = useCallback((blockId: string, seconds: number) => {
    setState((s) => ({
      ...s,
      listened: { ...s.listened, [blockId]: (s.listened[blockId] ?? 0) + seconds },
      lastListenAt: { ...s.lastListenAt, [blockId]: Date.now() },
    }));
  }, []);
  const startApproxListen = useCallback((blockId: string) => {
    setState((s) =>
      s.listenStartedAt[blockId] ? s : { ...s, listenStartedAt: { ...s.listenStartedAt, [blockId]: Date.now() } },
    );
  }, []);
  const click = useCallback((blockId: string) => {
    setState((s) => ({ ...s, clicked: { ...s.clicked, [blockId]: true } }));
  }, []);
  const join = useCallback(() => {
    sessionStorage.setItem(joinedKey, "1");
    setState((s) => ({ ...s, joined: true }));
  }, [joinedKey]);
  const endCountdown = useCallback((blockId: string) => {
    setState((s) => (s.ended[blockId] ? s : { ...s, ended: { ...s.ended, [blockId]: true } }));
  }, []);
  const nextStep = useCallback(() => {
    const steps = funnel.steps;
    const i = steps.findIndex((s) => s.id === stepRef.current.id);
    if (i >= 0 && i < steps.length - 1) onGoToStep(steps[i + 1].id);
  }, [funnel.steps, onGoToStep]);

  const value = useMemo<Runtime>(
    () => ({
      mode: "live",
      isPreview,
      previewUnlocked: false,
      funnel,
      step,
      state,
      openFormId,
      addListened,
      startApproxListen,
      click,
      join,
      endCountdown,
      openForm: setOpenFormId,
      goToStep: onGoToStep,
      nextStep,
    }),
    [funnel, step, isPreview, state, openFormId, addListened, startApproxListen, click, join, endCountdown, onGoToStep, nextStep],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

// ---------- locks -----------------------------------------------------------

export function listenedSeconds(state: RuntimeState, blockId: string): number {
  const exact = state.listened[blockId] ?? 0;
  const approxStart = state.listenStartedAt[blockId];
  const approx = approxStart ? Math.max(0, (state.now - approxStart) / 1000) : 0;
  return Math.max(exact, approx);
}

export type LockStatus = {
  unlocked: boolean;
  remaining: number | null; // seconds left on timed triggers, null if waiting on an action
  total: number; // the longest timed trigger, for the progress bar
};

function timedSeconds(t: Trigger): number | null {
  return t.kind === "listened" || t.kind === "time_on_page" ? t.seconds : null;
}

export function lockStatus(block: Block, rt: Runtime): LockStatus {
  const triggers = block.unlock?.when ?? [];
  if (triggers.length === 0) return { unlocked: true, remaining: 0, total: 0 };
  const total = Math.max(0, ...triggers.map((t) => timedSeconds(t) ?? 0));

  if (rt.mode === "editor") {
    return rt.previewUnlocked
      ? { unlocked: true, remaining: 0, total }
      : { unlocked: false, remaining: total > 0 ? total : null, total };
  }

  const s = rt.state;
  if (!s.startedAt) return { unlocked: false, remaining: total > 0 ? total : null, total };
  let remaining = 0;
  let waitingOnAction = false;
  for (const t of triggers) {
    switch (t.kind) {
      case "listened":
        remaining = Math.max(remaining, t.seconds - listenedSeconds(s, t.blockId));
        break;
      case "time_on_page":
        remaining = Math.max(remaining, t.seconds - (s.now - s.startedAt) / 1000);
        break;
      case "joined":
        if (!s.joined) waitingOnAction = true;
        break;
      case "clicked":
        if (!s.clicked[t.blockId]) waitingOnAction = true;
        break;
      case "countdown_ended":
        if (!s.ended[t.blockId]) waitingOnAction = true;
        break;
    }
  }
  remaining = Math.max(0, remaining);
  const unlocked = remaining <= 0 && !waitingOnAction;
  return { unlocked, remaining: waitingOnAction && remaining <= 0 ? null : remaining, total };
}

export function formatSeconds(sec: number) {
  const s = Math.ceil(sec);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}
