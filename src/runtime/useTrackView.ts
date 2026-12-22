"use client";

import { useEffect } from "react";
import { nextVisit, type VisitMark } from "@/lib/analytics/stats";
import { appUrl } from "@/lib/site";

// Visit analytics for a live funnel page (never the editor's preview).
// On open: one "view". While the page is on screen: its seconds so far,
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

function touchVisit(funnelId: string): string {
  const mark = nextVisit(read<VisitMark>(visitKey(funnelId)), Date.now(), () => crypto.randomUUID());
  write(visitKey(funnelId), mark);
  return mark.id;
}

// Plain text, so there's no CORS check before it and sendBeacon accepts it.
function send(data: object, beacon: boolean) {
  const url = appUrl("/api/track");
  const body = JSON.stringify(data);
  if (beacon && navigator.sendBeacon?.(url, body)) return;
  fetch(url, { method: "POST", body, keepalive: true, credentials: "omit" }).catch(() => {});
}

export function useTrackView(funnelId: string, stepId: string) {
  useEffect(() => {
    if (navigator.webdriver || new URLSearchParams(location.search).has("fresh")) return;

    const viewId = crypto.randomUUID();
    let started = false;
    let shownMs = 0;
    let shownSince: number | null = document.visibilityState === "visible" ? Date.now() : null;
    let sentSeconds = 0;

    const flush = () => {
      if (!started) return;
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
      send({ t: "view", f: funnelId, s: stepId, vr: visitorId(), vs: touchVisit(funnelId), v: viewId }, false);
    }, 300);
    const beat = window.setInterval(() => {
      if (document.visibilityState === "visible") flush();
    }, HEARTBEAT_MS);
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("pagehide", flush);

    return () => {
      flush(); // moving to another page of the funnel
      window.clearTimeout(start);
      window.clearInterval(beat);
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("pagehide", flush);
    };
  }, [funnelId, stepId]);
}
