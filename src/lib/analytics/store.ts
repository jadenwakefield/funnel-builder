import "server-only";
import { io } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { listMyFunnels, loadPublished, type FunnelSummary } from "@/lib/funnels";
import { daysOf, pathOf, pressesOf, sourcesOf, testOf, todayIn, type ActionRow, type DayRow, type SourceRow, type TestRow } from "./report";
import { funnelNumbers, rangeStart, type FunnelNumbers, type Range, type SignupRow, type StatRow, type StepInfo } from "./stats";

// The analytics page's reads, as the signed-in artist (RLS: own rows only).
// Visits come from funnel_stats() (funnel_events). Sign-ups come from
// fan_contacts: each fan is counted once, on the funnel and page they last
// joined from, in the range they first joined.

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
    funnel.publishedAt ? loadPublished(funnel.slug) : null,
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

export async function loadAnalytics(range: Range): Promise<FunnelAnalytics[]> {
  await io();
  const since = rangeStart(range, new Date())?.toISOString() ?? null;
  const supabase = await createClient();

  const [funnels, steps, stats, signups] = await Promise.all([
    listMyFunnels(),
    supabase.from("funnel_steps").select("id, funnel_id, name").order("position"),
    supabase.rpc("funnel_stats", { p_since: since }),
    (async () => {
      const rows: SignupRow[] = [];
      for (let from = 0; ; from += PAGE) {
        let q = supabase.from("fan_contacts").select("funnel_id, step_id").order("id").range(from, from + PAGE - 1);
        if (since) q = q.gte("created_at", since);
        const { data } = await q;
        rows.push(...(data ?? []));
        if (!data || data.length < PAGE) return rows;
      }
    })(),
  ]);

  const stepsOf = (funnelId: string): StepInfo[] =>
    (steps.data ?? []).filter((s) => s.funnel_id === funnelId).map((s) => ({ id: s.id, name: s.name }));
  const rows = (stats.data ?? []) as StatRow[];

  return funnels
    .filter((f) => f.publishedAt || rows.some((r) => r.funnel_id === f.id) || signups.some((s) => s.funnel_id === f.id))
    .map((f) => ({ funnel: f, numbers: funnelNumbers(f.id, stepsOf(f.id), rows, signups) }));
}
