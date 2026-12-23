import "server-only";
import { io } from "next/cache";
import { createClient, createPublicClient } from "@/lib/supabase/server";
import type { Block, Funnel, Theme } from "@/lib/types";
import { DEFAULT_THEME } from "@/editor/theme";

// Reads for the signed-in artist (RLS: own rows only) and for visitors
// (published snapshot only, through get_published_funnel).
// Each read starts with `await io()`: the Supabase client reads the clock, and
// these are per-request reads, never part of the prerendered shell.

export type FunnelSummary = { id: string; name: string; slug: string; status: string; updatedAt: string; publishedAt: string | null };

export async function listMyFunnels(): Promise<FunnelSummary[]> {
  await io();
  const supabase = await createClient();
  const { data } = await supabase
    .from("funnels")
    .select("id, name, slug, status, updated_at, published_at")
    .neq("status", "archived")
    .order("updated_at", { ascending: false });
  return (data ?? []).map((f) => ({ id: f.id, name: f.name, slug: f.slug, status: f.status, updatedAt: f.updated_at, publishedAt: f.published_at }));
}

export type DraftResult = { funnel: Funnel; publishedAt: string | null } | null;

export async function loadDraft(funnelId: string): Promise<DraftResult> {
  await io();
  if (!/^[0-9a-f-]{36}$/i.test(funnelId)) return null;
  const supabase = await createClient();
  const { data: f } = await supabase.from("funnels").select("id, name, slug, theme, published_at").eq("id", funnelId).maybeSingle();
  if (!f) return null;
  const { data: steps } = await supabase.from("funnel_steps").select("id, name, slug, type, draft").eq("funnel_id", funnelId).order("position");
  return {
    publishedAt: f.published_at,
    funnel: {
      id: f.id,
      name: f.name,
      slug: f.slug,
      theme: { ...DEFAULT_THEME, ...(f.theme as Partial<Theme>) },
      steps: (steps ?? []).map((s) => ({ id: s.id, name: s.name, slug: s.slug, type: "page", blocks: s.draft as Block[] })),
    },
  };
}

export async function loadPublished(slug: string): Promise<Funnel | null> {
  await io();
  if (!/^[a-z0-9-]{2,60}$/.test(slug)) return null;
  const { data } = await createPublicClient().rpc("get_published_funnel", { p_slug: slug });
  if (!data) return null;
  const f = data as Funnel;
  // The snapshot keeps the address it was published with. If the artist has
  // changed the address since, the page must use the current one (the one it
  // was found by): sign-ups (/api/join) and page links look the funnel up by it.
  return { ...f, slug, theme: { ...DEFAULT_THEME, ...f.theme } };
}
