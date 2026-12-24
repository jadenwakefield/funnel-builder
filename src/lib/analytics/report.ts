// The stats page's numbers for one funnel, from the rows of migration 0009's
// functions. Pure, so Node's test runner can check it.
import { findTest, judge, testWords, type Side, type Verdict, type VersionKey } from "../abtest.ts";
import type { Block, Funnel } from "@/lib/types";
import type { Action, Range } from "./stats.ts";

type Count = number | string; // Postgres sends bigint as text
export type ActionRow = { funnel_id: string; type: Action | "view"; block_id: string | null; label: string | null; visitors: Count };
export type SourceRow = { funnel_id: string; source: string; campaign: string; visitors: Count; joined: Count };
export type DayRow = { funnel_id: string; day: string; visitors: Count };

// ---------- the path: visited → played → unlocked → opened the form → joined ---

export type Stage = { key: Action | "view"; label: string; people: number; share: number };

function has(blocks: Block[], test: (b: Block) => boolean): boolean {
  return blocks.some((b) => test(b) || (b.children ?? []).some((col) => has(col, test)));
}

// A step shows if the live funnel can do it, or if fans already have. So a
// video nobody plays shows as 0, and a funnel with no video has no such step.
export function pathOf(funnelId: string, funnel: Pick<Funnel, "steps"> | null, rows: ActionRow[]): Stage[] {
  const total = (type: Stage["key"]) => Number(rows.find((r) => r.funnel_id === funnelId && r.type === type && r.block_id === null)?.visitors ?? 0);
  const can = (test: (b: Block) => boolean) => !!funnel?.steps.some((s) => has(s.blocks, test));
  const visitors = total("view");
  const stages: [Stage["key"], string, boolean][] = [
    ["view", "Visited", true],
    ["play", "Pressed play", can((b) => b.type === "video" || b.type === "music")],
    ["unlock", "Unlocked the reward", can((b) => !!b.unlock?.when.length)],
    ["form", "Opened the form", can((b) => b.type === "form")],
    ["join", "Joined", can((b) => b.type === "form")],
  ];
  return stages.flatMap(([key, label, show]) => {
    const people = total(key);
    return show || people > 0 ? [{ key, label, people, share: visitors > 0 ? Math.min(1, people / visitors) : 0 }] : [];
  });
}

// Fewer visitors than this and one person moves the numbers too much to say anything.
export const ENOUGH_VISITORS = 20;

const DROP_TIPS: Partial<Record<Stage["key"], string>> = {
  play: "Put the video or song at the very top, with a line that says why to press play.",
  unlock: "The wait may be too long. Try a shorter one, like 20 seconds.",
  form: "Make the button say what they get, and put it where they see it without scrolling.",
  join: "Ask for less. A form with only an email box is the easiest to finish.",
};

// Where the most people stop, as a share of those who got that far.
export function biggestDrop(stages: Stage[]): { from: Stage; to: Stage; lost: number; tip: string } | null {
  if ((stages[0]?.people ?? 0) < ENOUGH_VISITORS) return null;
  let worst: { from: Stage; to: Stage; lost: number; tip: string } | null = null;
  for (let i = 1; i < stages.length; i++) {
    const [from, to] = [stages[i - 1], stages[i]];
    const lost = from.people > 0 ? 1 - to.people / from.people : 0;
    if (lost > (worst?.lost ?? 0)) worst = { from, to, lost, tip: DROP_TIPS[to.key] ?? "" };
  }
  return worst;
}

// ---------- where they came from ------------------------------------------------

export type SourceLine = { source: string; visitors: number; joined: number; campaigns: { name: string; visitors: number; joined: number }[] };

export function sourcesOf(funnelId: string, rows: SourceRow[]): SourceLine[] {
  const by = new Map<string, SourceLine>();
  for (const r of rows) {
    if (r.funnel_id !== funnelId) continue;
    const line = by.get(r.source) ?? { source: r.source, visitors: 0, joined: 0, campaigns: [] };
    const [visitors, joined] = [Number(r.visitors), Number(r.joined)];
    line.visitors += visitors;
    line.joined += joined;
    if (r.campaign) line.campaigns.push({ name: r.campaign, visitors, joined });
    by.set(r.source, line);
  }
  for (const l of by.values()) l.campaigns.sort((a, b) => b.visitors - a.visitors);
  return [...by.values()].sort((a, b) => b.visitors - a.visitors || a.source.localeCompare(b.source));
}

// ---------- buttons and links ---------------------------------------------------

export function pressesOf(funnelId: string, rows: ActionRow[]): { id: string; label: string; people: number }[] {
  return rows
    .filter((r) => r.funnel_id === funnelId && r.type === "click" && r.block_id !== null && r.label)
    .map((r) => ({ id: `${r.block_id}|${r.label}`, label: r.label as string, people: Number(r.visitors) }))
    .sort((a, b) => b.people - a.people || a.label.localeCompare(b.label));
}

// ---------- the A/B test ----------------------------------------------------------

export type TestRow = { test_id: string; version: string; visitors: Count; joined: Count; pressed: Count; first_at: string };
export type TestResult = { page: string; words: Record<VersionKey, string>; goal: "join" | "press"; a: Side; b: Side; verdict: Verdict };

// The test on the live funnel, over its whole life. The goal is joining, or
// pressing a button when the funnel has no form to join with.
export function testOf(funnel: Pick<Funnel, "steps"> | null, rows: TestRow[], now: number): TestResult | null {
  const test = funnel && findTest(funnel);
  if (!test) return null;
  const goal = funnel.steps.some((s) => has(s.blocks, (b) => b.type === "form")) ? "join" : "press";
  const mine = rows.filter((r) => r.test_id === test.block.test.id);
  const side = (v: VersionKey): Side => {
    const r = mine.find((x) => x.version === v);
    return { visitors: Number(r?.visitors ?? 0), wins: Number((goal === "join" ? r?.joined : r?.pressed) ?? 0) };
  };
  const [a, b] = [side("a"), side("b")];
  const days = mine.length ? (now - Math.min(...mine.map((r) => Date.parse(r.first_at)))) / 86_400_000 : 0;
  return { page: test.step.name, words: testWords(test.block), goal, a, b, verdict: judge(a, b, days) };
}

// ---------- visitors a day ------------------------------------------------------

export type Day = { day: string; visitors: number }; // day: YYYY-MM-DD

export const DAYS_SHOWN: Record<Range, number> = { "7d": 7, "30d": 30, all: 90 };

export function daysOf(funnelId: string, rows: DayRow[], range: Range, today: string): Day[] {
  const by = new Map(rows.filter((r) => r.funnel_id === funnelId).map((r) => [r.day, Number(r.visitors)]));
  const end = Date.parse(`${today}T00:00:00Z`);
  return Array.from({ length: DAYS_SHOWN[range] }, (_, i) => {
    const day = new Date(end - (DAYS_SHOWN[range] - 1 - i) * 86_400_000).toISOString().slice(0, 10);
    return { day, visitors: by.get(day) ?? 0 };
  });
}

// The artist's time zone, from their browser. Anything odd falls back to Sydney.
export function safeZone(tz: string | undefined): string {
  try {
    return tz ? new Intl.DateTimeFormat("en-AU", { timeZone: tz }).resolvedOptions().timeZone : "Australia/Sydney";
  } catch {
    return "Australia/Sydney";
  }
}
export const todayIn = (tz: string, now: Date) =>
  new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit" }).format(now);

// ---------- tagged links --------------------------------------------------------

// The artist's link for one place, so its visits are named in the stats.
export function taggedLink(link: string, from: string, campaign: string): string {
  const q = new URLSearchParams();
  if (from) q.set("from", from);
  if (campaign) q.set("campaign", campaign);
  const s = q.toString().replace(/\+/g, "%20");
  return s ? `${link}?${s}` : link;
}
