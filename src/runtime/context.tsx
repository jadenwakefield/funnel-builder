"use client";

// What a page knows while a visitor is on it: how long they've been here, how
// long each song/video has played, what they've clicked, whether they've
// joined. Blocks read this to work out locks (SPEC section 4).
// The editor uses the same context in "editor" mode, where nothing ticks.

import { createContext, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import type { VersionKey } from "@/lib/abtest";
import type { Block, Funnel, Step, Trigger } from "@/lib/types";
import { allBlocks } from "@/lib/tree";
import { askHello, type Hello } from "@/runtime/fanApi";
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
// (so a corrected email replaces it); gift: the form's download link, if any;
// mailed: joining sent them an email.
export type Fan = { email: string; name: string; phone?: string; token?: string; gift?: string | null; mailed?: boolean };

// Which fan this is on the artist's list, and what they've done (migration 0018).
// key: from joining on this device, or from the email they came back through.
// knowing: still finding out, so nothing should ask them for anything yet.
export type Known = Hello & { key: string | null; knowing: boolean };
const NOBODY: Known = { key: null, knowing: false, name: "", since: null, surveys: [], parties: [] };

export type Runtime = {
  mode: "editor" | "live";
  // Live mode only: true on the artist's draft preview, false on the public page.
  isPreview: boolean;
  previewUnlocked: boolean;
  still?: boolean; // a small picture of the page (home, templates): players are drawn, not loaded
  funnel: Funnel;
  link: string; // the funnel's address to share
  version?: VersionKey; // public page: which half of an A/B test this fan sees
  step: Step;
  state: RuntimeState;
  fan: Known;
  // They've just answered a survey or saved a spot.
  did: (what: "surveys" | "parties", id: string) => void;
  // "Not you?": this device forgets who joined on it, and the page loads afresh.
  forget: () => void;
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
  // replace: Back skips this page (it had nothing for them).
  goToStep: (stepId: string, replace?: boolean) => void;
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
  still,
  children,
}: {
  funnel: Funnel;
  step: Step;
  previewUnlocked: boolean;
  still?: boolean;
  children: ReactNode;
}) {
  const value = useMemo<Runtime>(
    () => ({
      mode: "editor",
      isPreview: true,
      previewUnlocked,
      still,
      funnel,
      link: "",
      step,
      state: EMPTY_STATE,
      fan: NOBODY,
      did: noop,
      forget: noop,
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
    [funnel, step, previewUnlocked, still],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function LiveRuntime({
  funnel,
  step,
  link,
  onGoToStep,
  isPreview,
  version,
  track = noop,
  children,
}: {
  funnel: Funnel;
  step: Step;
  link: string;
  onGoToStep: (stepId: string, replace?: boolean) => void;
  isPreview: boolean;
  version?: VersionKey;
  track?: Track; // the public page's stats (useTrackView); nothing in the preview
  children: ReactNode;
}) {
  const joinedKey = `fb:joined:${funnel.id}`;
  const unlockedKey = `fb:unlocked:${funnel.id}`;
  const fanKey = `fb:fan:${funnel.id}`;
  const openKey = `fb:open:${funnel.id}`;
  const whoKey = `fb:key:${funnel.id}`; // the fan's key on this device
  const mailKey = `fb:mail:${funnel.id}`; // one that came in the address, not checked yet
  const [known, setKnown] = useState<Known>({ ...NOBODY, knowing: true });
  const [state, setState] = useState<RuntimeState>(EMPTY_STATE);
  const [openFormId, setOpenFormId] = useState<string | null>(null);
  const stepRef = useRef(step);
  useEffect(() => {
    stepRef.current = step;
  }, [step]);

  // A link in an email carries that email's id (?m=). Take it off the address
  // before anything else runs, so it's never sent to Meta, shared or saved.
  useLayoutEffect(() => {
    if (isPreview) return;
    const url = new URL(window.location.href);
    const m = url.searchParams.get("m");
    if (m === null) return;
    url.searchParams.delete("m");
    window.history.replaceState(window.history.state, "", url);
    if (/^[0-9a-f-]{36}$/i.test(m)) sessionStorage.setItem(mailKey, m);
  }, [isPreview, mailKey, step.id]);

  // Who is this? The key from an email wins, once the builder says it's real.
  // A key is only ever used to ask; what comes back is what they've done.
  const { id: funnelId, slug } = funnel;
  const meet = useCallback(
    async (key: string, mailed: boolean, mine: Pick<Hello, "name" | "since">): Promise<boolean> => {
      let hello: Hello | null;
      try {
        hello = await askHello(funnelId, slug, key);
      } catch {
        // No connection: carry on with what this device knows.
        if (!mailed) setKnown({ ...NOBODY, ...mine, key });
        return !mailed;
      }
      if (!hello) return false;
      const who = { name: hello.name || mine.name, since: hello.since ?? mine.since };
      localStorage.setItem(whoKey, JSON.stringify({ key, ...who }));
      localStorage.setItem(joinedKey, "1");
      setKnown({ ...hello, ...who, key, knowing: false });
      setState((s) => (s.joined ? s : { ...s, joined: true }));
      return true;
    },
    [funnelId, slug, whoKey, joinedKey],
  );
  useEffect(() => {
    let here = true;
    (async () => {
      const nobody = () => here && setKnown(NOBODY);
      if (isPreview) return nobody();
      if (new URLSearchParams(window.location.search).has("fresh")) {
        localStorage.removeItem(whoKey);
        sessionStorage.removeItem(mailKey);
        return nobody();
      }
      const mailed = sessionStorage.getItem(mailKey);
      sessionStorage.removeItem(mailKey);
      const stored = readJson<{ key: string; name: string; since: string | null }>(localStorage, whoKey);
      if (mailed && (await meet(mailed, true, { name: "", since: null }))) return;
      if (stored?.key) {
        if (await meet(stored.key, false, stored)) return;
        localStorage.removeItem(whoKey); // no longer on the list
      }
      nobody();
    })();
    return () => {
      here = false;
    };
  }, [isPreview, whoKey, mailKey, meet]);

  const did = useCallback((what: "surveys" | "parties", id: string) => setKnown((k) => (k[what].includes(id) ? k : { ...k, [what]: [...k[what], id] })), []);
  const forget = useCallback(() => {
    for (const k of [whoKey, joinedKey, unlockedKey]) (isPreview ? sessionStorage : localStorage).removeItem(k);
    sessionStorage.removeItem(fanKey);
    // Pages they've been through are kept, with their email and answers still
    // typed in. Loading afresh is the only way to be sure all of it is gone.
    window.location.reload();
  }, [whoKey, joinedKey, unlockedKey, fanKey, isPreview]);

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
      if (isPreview || !fan?.token) return;
      const mine = { name: fan.name, since: new Date().toISOString() };
      localStorage.setItem(whoKey, JSON.stringify({ key: fan.token, ...mine }));
      setKnown({ ...NOBODY, ...mine, key: fan.token, knowing: true });
      meet(fan.token, false, mine).then((ok) => ok || setKnown({ ...NOBODY, ...mine, key: fan.token! }));
    },
    [joinedKey, fanKey, whoKey, isPreview, track, meet],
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
      link,
      version,
      step,
      state,
      fan: known,
      did,
      forget,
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
    [funnel, link, version, step, isPreview, state, known, did, forget, openFormId, addListened, startApproxListen, click, formSeen, join, rememberUnlock, reopenForm, endCountdown, onGoToStep, nextStep],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export const onTheList = (rt: Runtime) => !!rt.fan.key || rt.state.joined;

// What this person gets of a page. Under a backstage pass that's only for people
// who've joined, nobody else sees more than a form to join with.
export function pageFor(blocks: Block[], rt: Runtime): Block[] {
  const at = rt.mode === "live" && !onTheList(rt) ? blocks.findIndex((b) => b.type === "pass" && b.props.only !== false) : -1;
  return at < 0 ? blocks : blocks.filter((b, i) => i <= at || allBlocks([b]).some((x) => x.type === "form"));
}

// Takes somebody who hasn't joined to a form: the one on this page, or else the
// first page that has one.
export function askToJoin(rt: Runtime) {
  const steps = [rt.step, ...rt.funnel.steps.filter((s) => s.id !== rt.step.id)];
  for (const s of steps) {
    const all = allBlocks(s.blocks);
    const form = all.find((b) => b.type === "form");
    if (!form) continue;
    if (s.id !== rt.step.id) return rt.goToStep(s.id);
    if (form.props.display === "popup") return rt.openForm(form.id);
    // A form in the Reward card has no place of its own, so go to the card.
    const at = form.props.display === "card" ? (all.find((b) => b.props.form === form.id)?.id ?? form.id) : form.id;
    const el = document.getElementById(`fb-${at}`);
    el?.scrollIntoView({ behavior: "smooth", block: "center" });
    el?.querySelector<HTMLInputElement>("input")?.focus({ preventScroll: true });
    return;
  }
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
