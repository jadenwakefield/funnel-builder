// Visit analytics: the pure parts (no database, no browser), so they can be
// tested with Node's own test runner. Used by /api/track, the page tracker
// and the analytics page.
import { tidy, type Source } from "./source.ts";

export const RANGES = { "7d": "Last 7 days", "30d": "Last 30 days", all: "All time" } as const;
export type Range = keyof typeof RANGES;

export function parseRange(v: unknown): Range {
  return v === "7d" || v === "all" ? v : "30d";
}

// Where a range starts, or null for all time.
export function rangeStart(range: Range, now: Date): Date | null {
  if (range === "all") return null;
  const days = range === "7d" ? 7 : 30;
  return new Date(now.getTime() - days * 24 * 60 * 60 * 1000);
}

// Link preview fetchers, search engines, uptime checks and scripts.
// Real browsers never say any of these words.
const BOT = /bot|crawl|spider|slurp|preview|externalhit|facebookcatalog|whatsapp|telegram|discord|skype|embedly|headless|lighthouse|pagespeed|pingdom|uptime|monitor|curl|wget|python|axios|node-fetch|undici|go-http|java\/|okhttp|httpclient|scrapy|phantom|selenium|puppeteer|playwright/i;

export function isBot(userAgent: string | null | undefined): boolean {
  const ua = (userAgent ?? "").trim();
  return ua.length < 10 || BOT.test(ua);
}

// A visit is page views with no gap longer than this.
export const VISIT_GAP_MS = 30 * 60 * 1000;

// from: where the visit started. It stays the same for every page of the visit.
export type VisitMark = { id: string; at: number; from?: Source };

// Keep the current visit if the fan was here recently, or start a new one.
export function nextVisit(prev: VisitMark | null, now: number, makeId: () => string): VisitMark {
  if (prev && typeof prev.id === "string" && now - prev.at >= 0 && now - prev.at < VISIT_GAP_MS) return { ...prev, at: now };
  return { id: makeId(), at: now };
}

export const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const MAX_SECONDS = 3 * 60 * 60;

// What fans do on a page. "form": the form opened, or they started filling it in.
// "test": which version of an A/B test they were shown (abtest.ts).
export const ACTIONS = ["play", "unlock", "form", "join", "click", "test"] as const;
export type Action = (typeof ACTIONS)[number];

// What /api/track accepts. Anything else is ignored.
export type TrackBody =
  | { t: "view"; funnelId: string; stepId: string; visitorId: string; visitId: string; viewId: string; source: string; campaign: string }
  | { t: "do"; viewId: string; action: Action; blockId: string; label: string }
  | { t: "time"; viewId: string; seconds: number };

export function parseTrackBody(raw: unknown): TrackBody | null {
  if (!raw || typeof raw !== "object") return null;
  const b = raw as Record<string, unknown>;
  const id = (v: unknown) => (typeof v === "string" && UUID.test(v) ? v.toLowerCase() : null);
  if (b.t === "view") {
    const [funnelId, stepId, visitorId, visitId, viewId] = [id(b.f), id(b.s), id(b.vr), id(b.vs), id(b.v)];
    if (!funnelId || !stepId || !visitorId || !visitId || !viewId) return null;
    return { t: "view", funnelId, stepId, visitorId, visitId, viewId, source: tidy(b.src, 40), campaign: tidy(b.cmp, 60) };
  }
  if (b.t === "do") {
    const viewId = id(b.v);
    const action = ACTIONS.find((a) => a === b.a);
    if (!viewId || !action) return null;
    const text = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "");
    return { t: "do", viewId, action, blockId: text(b.b, 40), label: text(b.l, 80) };
  }
  if (b.t === "time") {
    const viewId = id(b.v);
    const seconds = typeof b.sec === "number" && Number.isFinite(b.sec) ? Math.round(b.sec) : NaN;
    if (!viewId || !(seconds >= 1)) return null;
    return { t: "time", viewId, seconds: Math.min(seconds, MAX_SECONDS) };
  }
  return null;
}

export function averageSeconds(totalSeconds: number, count: number): number | null {
  return count > 0 ? totalSeconds / count : null;
}

// Sign-ups out of unique visitors, 0 to 1. Null when there were no visitors.
export function conversionRate(signups: number, visitors: number): number | null {
  return visitors > 0 ? signups / visitors : null;
}

export function formatDuration(seconds: number | null): string {
  if (seconds === null) return "–";
  const s = Math.round(seconds);
  if (s < 60) return `${s}s`;
  const m = Math.floor(s / 60);
  if (m < 60) return `${m}m ${String(s % 60).padStart(2, "0")}s`;
  return `${Math.floor(m / 60)}h ${String(m % 60).padStart(2, "0")}m`;
}

export function formatPercent(rate: number | null): string {
  if (rate === null) return "–";
  const p = rate < 1 ? Math.min(99, rate * 100) : rate * 100; // "100%" only when it's everyone
  return `${p >= 9.95 || p === 0 ? Math.round(p) : p.toFixed(1)}%`;
}

// Rows from funnel_stats(): step_id null is the funnel's own total.
export type StatRow = { funnel_id: string; step_id: string | null; views: number | string; visitors: number | string; visits: number | string; seconds: number | string };
export type SignupRow = { funnel_id: string | null; step_id: string | null; makes_music?: boolean };
export type StepInfo = { id: string; name: string };

export type Numbers = { visitors: number; views: number; signups: number; avgSeconds: number | null; conversion: number | null };
export type PageNumbers = Numbers & { stepId: string; name: string };
export type FunnelNumbers = Numbers & { visits: number; musicians: number; pages: PageNumbers[] };

const n = (v: number | string | undefined) => Number(v ?? 0) || 0;

// Put the database rows and the sign-ups together for one funnel.
// Funnel: average visit time = on-screen seconds over all pages / visits.
// Page: average time = on-screen seconds on that page / its views.
// Pages are in the funnel's order; pages that have gone but still have
// numbers come last as "Removed page".
export function funnelNumbers(funnelId: string, steps: StepInfo[], rows: StatRow[], signups: SignupRow[]): FunnelNumbers {
  const mine = rows.filter((r) => r.funnel_id === funnelId);
  const total = mine.find((r) => r.step_id === null);
  const fans = signups.filter((s) => s.funnel_id === funnelId);
  const byStep = new Map(mine.filter((r) => r.step_id !== null).map((r) => [r.step_id as string, r]));
  const ids = [...steps.map((s) => s.id), ...[...byStep.keys()].filter((id) => !steps.some((s) => s.id === id))];
  for (const f of fans) if (f.step_id && !ids.includes(f.step_id)) ids.push(f.step_id);

  const pages = ids.map((id): PageNumbers => {
    const r = byStep.get(id);
    const visitors = n(r?.visitors);
    const views = n(r?.views);
    const signupCount = fans.filter((f) => f.step_id === id).length;
    return {
      stepId: id,
      name: steps.find((s) => s.id === id)?.name ?? "Removed page",
      visitors,
      views,
      signups: signupCount,
      avgSeconds: averageSeconds(n(r?.seconds), views),
      conversion: conversionRate(signupCount, visitors),
    };
  });

  const visitors = n(total?.visitors);
  const visits = n(total?.visits);
  return {
    visitors,
    views: n(total?.views),
    visits,
    signups: fans.length,
    musicians: fans.filter((f) => f.makes_music).length,
    avgSeconds: averageSeconds(n(total?.seconds), visits),
    conversion: conversionRate(fans.length, visitors),
    pages,
  };
}
