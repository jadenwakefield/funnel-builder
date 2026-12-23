"use client";

// What a page knows while a visitor is on it: how long they've been here, how
// long each song/video has played, what they've clicked, whether they've
// joined. Blocks read this to work out locks (SPEC section 4).
// The editor uses the same context in "editor" mode, where nothing ticks.

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import type { VersionKey } from "@/lib/abtest";
import type { Block, Funnel, Step, Trigger } from "@/lib/types";
import type { Track } from "@/runtime/useTrackView";

export type RuntimeState = {
  startedAt: number;
  now: number;
  listened: Record<string, number>; // exact seconds played (our players / service APIs)
  lastListenAt: Record<string, number>; // when each player last reported playing (for "playing" vs "paused")
  listenStartedAt: Record<string, number>; // approximate: first tap on an embed we can't read
  clicked: Record<string, true>;
  joined: boolean;
  ended: Record<string, true>;
  // Unlocks this fan earned on an earlier visit (public page only), so they
  // never have to watch the same 30 seconds twice. Read once per page.
  remembered: Record<string, true>;
  // What they typed into the form, kept on their own device for this visit so
  // the next page can say where the email went. Never sent anywhere.
  fan: Fan | null;
};

// The fan who joined on this device. token: their entry on the artist's list
// (so a corrected email replaces it); gift: the form's download link, if any.
export type Fan = { email: string; name: string; phone?: string; token?: string; gift?: string | null };

export type Runtime = {
  mode: "editor" | "live";
  // Live mode only: true on the artist's draft preview, false on the public page.
  isPreview: boolean;
  previewUnlocked: boolean;
  funnel: Funnel;
  version?: VersionKey; // public page: which half of an A/B test this fan sees
  step: Step;
  state: RuntimeState;
  openFormId: string | null;
  addListened: (blockId: string, seconds: number) => void;
  startApproxListen: (blockId: string) => void;
  // label: which button or link it was, for the stats (blocks can hold several).
  click: (blockId: string, label?: string) => void;
  // The form opened, or a fan started filling it in (stats only).
  formSeen: (blockId: string) => void;
  join: (fan?: Fan, formId?: string) => void;
  rememberUnlock: (blockId: string) => void;
  // Go to a step and open a pop-up form there ("Wrong email? Change it").
  reopenForm: (formId: string, stepId: string) => void;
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
  remembered: {},
  fan: null,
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
      formSeen: noop,
      join: noop,
      rememberUnlock: noop,
      reopenForm: noop,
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
  version,
  track = noop,
  children,
}: {
  funnel: Funnel;
  step: Step;
  onGoToStep: (stepId: string) => void;
  isPreview: boolean;
  version?: VersionKey;
  track?: Track; // the public page's stats (useTrackView); nothing in the preview
  children: ReactNode;
}) {
  const joinedKey = `fb:joined:${funnel.id}`;
  const unlockedKey = `fb:unlocked:${funnel.id}`;
  const fanKey = `fb:fan:${funnel.id}`;
  const openKey = `fb:open:${funnel.id}`;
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
    // The public page remembers a fan across visits; the artist's preview
    // forgets when the tab closes, so they can keep testing it as a new fan.
    // Add ?fresh to the link to see the public page as a new fan.
    const keep = isPreview ? sessionStorage : localStorage;
    if (new URLSearchParams(window.location.search).has("fresh")) {
      for (const k of [joinedKey, unlockedKey]) keep.removeItem(k);
      sessionStorage.removeItem(fanKey);
    }
    const joined = keep.getItem(joinedKey) === "1";
    const remembered = isPreview ? {} : readJson<Record<string, true>>(keep, unlockedKey) ?? {};
    const fan = readJson<Fan>(sessionStorage, fanKey);
    const reopen = sessionStorage.getItem(openKey);
    sessionStorage.removeItem(openKey);
    // eslint-disable-next-line react-hooks/set-state-in-effect -- the clock must start on the client
    setState({ ...EMPTY_STATE, startedAt: start, now: start, joined, remembered, fan });
    setOpenFormId(reopen && stepRef.current.blocks.some((b) => b.id === reopen) ? reopen : null);
    const t = setInterval(() => setState((s) => ({ ...s, now: Date.now() })), 250);
    return () => clearInterval(t);
  }, [joinedKey, unlockedKey, fanKey, openKey, isPreview, step.id]);

  const addListened = useCallback((blockId: string, seconds: number) => {
    track("play", blockId);
    setState((s) => ({
      ...s,
      listened: { ...s.listened, [blockId]: (s.listened[blockId] ?? 0) + seconds },
      lastListenAt: { ...s.lastListenAt, [blockId]: Date.now() },
    }));
  }, [track]);
  const startApproxListen = useCallback((blockId: string) => {
    track("play", blockId);
    setState((s) =>
      s.listenStartedAt[blockId] ? s : { ...s, listenStartedAt: { ...s.listenStartedAt, [blockId]: Date.now() } },
    );
  }, [track]);
  const click = useCallback((blockId: string, label?: string) => {
    track("click", blockId, label);
    setState((s) => ({ ...s, clicked: { ...s.clicked, [blockId]: true } }));
  }, [track]);
  const formSeen = useCallback((blockId: string) => track("form", blockId), [track]);
  const join = useCallback(
    (fan?: Fan, formId?: string) => {
      track("join", formId);
      (isPreview ? sessionStorage : localStorage).setItem(joinedKey, "1");
      if (fan) sessionStorage.setItem(fanKey, JSON.stringify(fan));
      setState((s) => ({ ...s, joined: true, fan: fan ?? s.fan }));
    },
    [joinedKey, fanKey, isPreview, track],
  );
  const rememberUnlock = useCallback(
    (blockId: string) => {
      if (isPreview) return;
      const all = readJson<Record<string, true>>(localStorage, unlockedKey) ?? {};
      if (all[blockId]) return;
      track("unlock", blockId);
      localStorage.setItem(unlockedKey, JSON.stringify({ ...all, [blockId]: true }));
    },
    [unlockedKey, isPreview, track],
  );
  const reopenForm = useCallback(
    (formId: string, stepId: string) => {
      if (stepId === stepRef.current.id) return setOpenFormId(formId);
      sessionStorage.setItem(openKey, formId);
      onGoToStep(stepId);
    },
    [openKey, onGoToStep],
  );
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
      version,
      step,
      state,
      openFormId,
      addListened,
      startApproxListen,
      click,
      formSeen,
      join,
      rememberUnlock,
      reopenForm,
      endCountdown,
      openForm: setOpenFormId,
      goToStep: onGoToStep,
      nextStep,
    }),
    [funnel, version, step, isPreview, state, openFormId, addListened, startApproxListen, click, formSeen, join, rememberUnlock, reopenForm, endCountdown, onGoToStep, nextStep],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

function readJson<T>(store: Storage, key: string): T | null {
  try {
    const v = store.getItem(key);
    return v ? (JSON.parse(v) as T) : null;
  } catch {
    return null;
  }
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
  if (s.remembered[block.id]) return { unlocked: true, remaining: 0, total };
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
