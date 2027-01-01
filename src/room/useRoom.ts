"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { Look, Now, Post } from "@/lib/room/room";
import { call, type Place } from "./api";

// Keeps the room up to date: asks every few seconds while someone is looking, less
// when they've gone quiet, and not at all while the tab is hidden. An answer with
// nothing new in it is tiny (room_look in migration 0025).
const BUSY = 4_000;
const QUIET = 20_000;
const QUIET_AFTER = 2 * 60_000;

export function useRoom(place: Place, first: Look, onOut: () => void) {
  const [look, setLook] = useState(first);
  const [lost, setLost] = useState(false);
  // Older posts they asked for, under what the room keeps fresh.
  const [older, setOlder] = useState<{ stage: Post[]; chat: Post[] }>({ stage: [], chat: [] });
  const version = useRef(first.version);
  const turn = useRef(0);
  const out = useRef(onOut);
  useEffect(() => {
    out.current = onOut;
  });
  const key = JSON.stringify(place);

  const refresh = useCallback(async () => {
    const mine = ++turn.current;
    const a = await call<Look | Now>(JSON.parse(key) as Place, "look", { version: version.current });
    if (mine !== turn.current) return; // a newer answer is on its way
    if (!a.ok) {
      if (a.status === 401 || a.status === 403) out.current();
      else setLost(true);
      return;
    }
    setLost(false);
    version.current = a.data.version;
    setLook((l) => ({ ...l, ...a.data }));
  }, [key]);

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    let touched = Date.now();
    let over = false;
    const next = () => {
      clearTimeout(timer);
      if (over || document.hidden) return;
      timer = setTimeout(() => void refresh().finally(next), Date.now() - touched > QUIET_AFTER ? QUIET : BUSY);
    };
    const woke = () => {
      const slept = Date.now() - touched > QUIET_AFTER;
      touched = Date.now();
      if (slept) next();
    };
    const shown = () => {
      touched = Date.now();
      if (document.hidden) clearTimeout(timer);
      else void refresh().finally(next);
    };
    next();
    document.addEventListener("visibilitychange", shown);
    for (const e of ["pointermove", "keydown", "touchstart"]) window.addEventListener(e, woke, { passive: true });
    return () => {
      over = true;
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", shown);
      for (const e of ["pointermove", "keydown", "touchstart"]) window.removeEventListener(e, woke);
    };
  }, [refresh]);

  // Shows a press straight away. The next answer from the server puts it right if it didn't take.
  const patch = useCallback((id: string, change: (p: Post) => Post | null) => {
    const through = (list: Post[]): Post[] =>
      list.flatMap((p) => {
        const q = p.id === id ? change(p) : p;
        return q ? [q.replies ? { ...q, replies: through(q.replies) } : q] : [];
      });
    setLook((l) => ({ ...l, stage: through(l.stage), chat: through(l.chat) }));
    setOlder((o) => ({ stage: through(o.stage), chat: through(o.chat) }));
  }, []);

  const addOlder = useCallback((where: "stage" | "chat", posts: Post[]) => setOlder((o) => ({ ...o, [where]: [...o[where], ...posts] })), []);

  return { look, older, addOlder, lost, refresh, patch };
}
