import "server-only";
import { io } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { listMyFunnels, type FunnelSummary } from "@/lib/funnels";
import { funnelNumbers, rangeStart, type FunnelNumbers, type Range, type SignupRow, type StatRow, type StepInfo } from "./stats";

// The analytics page's reads, as the signed-in artist (RLS: own rows only).
// Visits come from funnel_stats() (funnel_events). Sign-ups come from
// fan_contacts: each fan is counted once, on the funnel and page they last
// joined from, in the range they first joined.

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
