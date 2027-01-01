import "server-only";
import { io } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { listMyFunnels, loadMyLive, type FunnelSummary } from "@/lib/funnels";
import { daysOf, pathOf, pressesOf, sourcesOf, testOf, todayIn, type ActionRow, type DayRow, type SourceRow, type TestRow } from "./report";
import { funnelNumbers, rangeStart, type FunnelNumbers, type Range, type SignupRow, type StatRow, type StepInfo } from "./stats";

// The analytics page's reads, as the signed-in artist (RLS: own rows only).
// Visits come from funnel_stats() (funnel_events). Sign-ups come from
// funnel_joins (database update 0021): each funnel counts everyone who joined
// on it once, on the page and day they first did. Joining a second funnel
// counts there too, and takes nothing off the first.

// One funnel in depth. Before database update 0009 its functions aren't there
// yet, and those parts are simply empty.
export async function loadDetail(funnel: FunnelSummary, range: Range, zone: string) {
  await io();
  const now = new Date();
  const since = rangeStart(range, now)?.toISOString() ?? null;
  const supabase = await createClient();
  const [sources, actions, days, tests, live] = await Promise.all([
    supabase.rpc("funnel_sources", { p_since: since }).eq("funnel_id", funnel.id),
    supabase.rpc("funnel_action_stats", { p_since: since }).eq("funnel_id", funnel.id),
    supabase.rpc("funnel_days", { p_since: since, p_tz: zone }).eq("funnel_id", funnel.id),
    supabase.rpc("funnel_tests", { p_funnel_id: funnel.id }), // database update 0010
    funnel.publishedAt ? loadMyLive(funnel.id) : null,
  ]);
  const actionRows = (actions.data ?? []) as ActionRow[];
  return {
    days: days.error ? null : daysOf(funnel.id, days.data as DayRow[], range, todayIn(zone, now)),
    test: tests.error ? null : testOf(live, (tests.data ?? []) as TestRow[], now.getTime()),
    path: pathOf(funnel.id, live, actionRows),
    sources: sourcesOf(funnel.id, (sources.data ?? []) as SourceRow[]),
    presses: pressesOf(funnel.id, actionRows),
  };
}

export type FunnelAnalytics = { funnel: FunnelSummary; numbers: FunnelNumbers };

const PAGE = 1000; // Supabase returns at most 1000 rows a request

// Before database update 0023 nobody is marked as making music. Before 0021
// there's no funnel_joins: count each fan on the funnel they joined from last.
async function loadSignups(supabase: Awaited<ReturnType<typeof createClient>>, since: string | null): Promise<SignupRow[]> {
  const rows: SignupRow[] = [];
  let music = true;
  let old = false;
  for (let from = 0; ; from += PAGE) {
    const base = old ? supabase.from("fan_contacts").select("funnel_id, step_id").order("id") : supabase.from("funnel_joins").select(music ? "funnel_id, step_id, makes_music" : "funnel_id, step_id").order("funnel_id").order("fan_id");
    const { data, error } = await (since ? base.gte(old ? "created_at" : "joined_at", since) : base).range(from, from + PAGE - 1);
    if (error?.code === "42703" && music) {
      music = false;
      from = -PAGE;
      continue;
    }
    if (error?.code === "PGRST205" && !old) {
      old = true;
      from = -PAGE; // start over
      continue;
    }
    if (error) throw new Error(`sign-ups: ${error.code}`); // never a wrong number shown as a real one
    rows.push(...(data as unknown as SignupRow[]));
    if (data.length < PAGE) return rows;
  }
}

export async function loadAnalytics(range: Range): Promise<FunnelAnalytics[]> {
  await io();
  const since = rangeStart(range, new Date())?.toISOString() ?? null;
  const supabase = await createClient();

  const [funnels, steps, stats, signups] = await Promise.all([
    listMyFunnels(),
    supabase.from("funnel_steps").select("id, funnel_id, name").order("position"),
    supabase.rpc("funnel_stats", { p_since: since }),
    loadSignups(supabase, since),
  ]);

  const stepsOf = (funnelId: string): StepInfo[] =>
    (steps.data ?? []).filter((s) => s.funnel_id === funnelId).map((s) => ({ id: s.id, name: s.name }));
  const rows = (stats.data ?? []) as StatRow[];

  return funnels
    .filter((f) => f.publishedAt || rows.some((r) => r.funnel_id === f.id) || signups.some((s) => s.funnel_id === f.id))
    .map((f) => ({ funnel: f, numbers: funnelNumbers(f.id, stepsOf(f.id), rows, signups) }));
}
