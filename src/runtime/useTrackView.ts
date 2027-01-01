"use client";

import { useCallback, useEffect, useRef } from "react";
import { sourceOf } from "@/lib/analytics/source";
import { nextVisit, type Action, type VisitMark } from "@/lib/analytics/stats";
import { apiUrl } from "@/lib/site";

// Visit analytics for a live funnel page (never the editor's preview).
// On open: one "view", with where the fan came from (source.ts). Then what they
// do there: the function this returns, called by LiveRuntime. While the page is on screen: its seconds so far,
// sent every 30 seconds, when the tab is hidden, and when the fan leaves.
// Privacy: a random visitor id in localStorage, no cookies, nothing about
// the fan. Opening a link with ?fresh (the artist testing) isn't counted.

const VISITOR_KEY = "fb:visitor";
const visitKey = (funnelId: string) => `fb:visit:${funnelId}`;
const HEARTBEAT_MS = 30_000;

function read<T>(key: string): T | null {
  try {
    const v = localStorage.getItem(key);
    return v ? (JSON.parse(v) as T) : null;
  } catch {
    return null;
  }
}

function write(key: string, value: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Storage full or blocked: the visit is still counted, just not linked.
  }
}

function visitorId(): string {
  const known = read<string>(VISITOR_KEY);
  if (known) return known;
  const id = crypto.randomUUID();
  write(VISITOR_KEY, id);
  return id;
}

function touchVisit(funnelId: string): VisitMark {
  const mark = nextVisit(read<VisitMark>(visitKey(funnelId)), Date.now(), () => crypto.randomUUID());
  mark.from ??= sourceOf(location.search, document.referrer, navigator.userAgent, [location.hostname]);
  write(visitKey(funnelId), mark);
  return mark;
}

// Where this visit started, for a fan who says they make music. "" when it isn't counted.
export function cameFrom(funnelId: string): string {
  const from = read<VisitMark>(visitKey(funnelId))?.from;
  return from ? [from.source, from.campaign].filter(Boolean).join(" / ") : "";
}

// Plain text, so there's no CORS check before it and sendBeacon accepts it.
function send(data: object, beacon: boolean) {
  const url = apiUrl("/api/track");
  const body = JSON.stringify(data);
  if (beacon && navigator.sendBeacon?.(url, body)) return Promise.resolve();
  return fetch(url, { method: "POST", body, keepalive: true, credentials: "omit" }).then(
    () => {},
    () => {},
  );
}

export type Track = (action: Action, blockId?: string, label?: string) => void;

export function useTrackView(funnelId: string, stepId: string): Track {
  // Set while a page is being counted. Anything done before that waits its turn.
  const report = useRef<Track | null>(null);
  useEffect(() => {
    if (navigator.webdriver || new URLSearchParams(location.search).has("fresh")) return;

    const viewId = crypto.randomUUID();
    let started = false;
    let shownMs = 0;
    let shownSince: number | null = document.visibilityState === "visible" ? Date.now() : null;
    let sentSeconds = 0;

    // Each thing counts once a page view. The view must be saved first, so
    // actions wait for its answer, or go at once if the fan is leaving.
    const done = new Set<string>();
    let waiting: object[] | null = [];
    const sendWaiting = () => {
      const list = waiting ?? [];
      waiting = null;
      for (const a of list) send(a, true);
    };
    report.current = (action, blockId = "", label = "") => {
      const key = `${action}|${blockId}|${label}`;
      if (done.has(key)) return;
      done.add(key);
      const data = { t: "do", v: viewId, a: action, b: blockId, l: label.slice(0, 80) };
      if (waiting) waiting.push(data);
      else send(data, true);
    };

    const flush = () => {
      if (!started) return;
      if (waiting?.length) sendWaiting();
      const now = Date.now();
      const total = shownMs + (shownSince === null ? 0 : now - shownSince);
      const seconds = Math.round(total / 1000);
      if (seconds < 1 || seconds <= sentSeconds) return;
      sentSeconds = seconds;
      touchVisit(funnelId);
      send({ t: "time", v: viewId, sec: seconds }, true);
    };

    const onVisibility = () => {
      if (document.visibilityState === "hidden") {
        flush();
        if (shownSince !== null) shownMs += Date.now() - shownSince;
        shownSince = null;
      } else if (shownSince === null) {
        shownSince = Date.now();
      }
    };

    // Wait a moment before counting: React runs this twice in development,
    // and a page swapped away at once wasn't really seen.
    const start = window.setTimeout(() => {
      started = true;
      const visit = touchVisit(funnelId);
      send({ t: "view", f: funnelId, s: stepId, vr: visitorId(), vs: visit.id, v: viewId, src: visit.from?.source, cmp: visit.from?.campaign }, false).then(sendWaiting);
    }, 300);
    const beat = window.setInterval(() => {
      if (document.visibilityState === "visible") flush();
    }, HEARTBEAT_MS);
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("pagehide", flush);

    return () => {
      flush(); // moving to another page of the funnel
      report.current = null;
      window.clearTimeout(start);
      window.clearInterval(beat);
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("pagehide", flush);
    };
  }, [funnelId, stepId]);

  return useCallback<Track>((...args) => report.current?.(...args), []);
}
