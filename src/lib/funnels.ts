import "server-only";
import { io } from "next/cache";
import { createClient, createPublicClient } from "@/lib/supabase/server";
import { joined } from "@/lib/artist-os/joined";
import { allBlocks } from "@/lib/tree";
import type { Block, Funnel, Theme } from "@/lib/types";
import { DEFAULT_THEME } from "@/editor/theme";
import { pageRoot, type Address, type Where } from "@/lib/site";
import { slugify } from "@/lib/slug";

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

// Every funnel with its pages, for the pictures of them on the home page.
export type FunnelPages = FunnelSummary & { funnel: Funnel };

export async function listMyPages(): Promise<FunnelPages[]> {
  await io();
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("funnels")
    .select("id, name, slug, status, theme, updated_at, published_at, funnel_steps(id, name, slug, position, draft)")
    .neq("status", "archived")
    .order("updated_at", { ascending: false })
    .order("position", { referencedTable: "funnel_steps" });
  if (error) throw new Error(`funnels: ${error.code}`);
  return (data ?? []).map((f) => ({
    id: f.id,
    name: f.name,
    slug: f.slug,
    status: f.status,
    updatedAt: f.updated_at,
    publishedAt: f.published_at,
    funnel: {
      id: f.id,
      name: f.name,
      slug: f.slug,
      theme: { ...DEFAULT_THEME, ...(f.theme as Partial<Theme>) },
      steps: f.funnel_steps.map((s) => ({ id: s.id, name: s.name, slug: s.slug, type: "page", blocks: s.draft as Block[] })),
    },
  }));
}

// live: what fans see now, to tell the artist what isn't published yet.
export type DraftResult = { funnel: Funnel; publishedAt: string | null; live: Funnel | null } | null;

export async function loadDraft(funnelId: string): Promise<DraftResult> {
  await io();
  if (!/^[0-9a-f-]{36}$/i.test(funnelId)) return null;
  const supabase = await createClient();
  const { data: f } = await supabase.from("funnels").select("id, name, slug, theme, published_at, published").eq("id", funnelId).maybeSingle();
  if (!f) return null;
  const { data: steps } = await supabase.from("funnel_steps").select("id, name, slug, type, draft").eq("funnel_id", funnelId).order("position");
  const live = f.published as Funnel | null;
  return {
    publishedAt: f.published_at,
    live: live && { ...live, theme: { ...DEFAULT_THEME, ...live.theme } },
    funnel: {
      id: f.id,
      name: f.name,
      slug: f.slug,
      theme: { ...DEFAULT_THEME, ...(f.theme as Partial<Theme>) },
      steps: (steps ?? []).map((s) => ({ id: s.id, name: s.name, slug: s.slug, type: "page", blocks: s.draft as Block[] })),
    },
  };
}

// The artist's name, from the Hero of the first funnel that has one.
export const artistIn = (funnels: Funnel[]) =>
  funnels
    .flatMap((f) => f.steps.flatMap((s) => allBlocks(s.blocks)))
    .map((b) => (b.type === "hero" ? String(b.props.artist ?? "").trim() : ""))
    .find((n) => n && n !== "Your artist name") ?? "";

// Their photo, from the first Hero that has one.
const photoIn = (funnels: Funnel[]) =>
  funnels
    .flatMap((f) => f.steps.flatMap((s) => allBlocks(s.blocks)))
    .map((b) => (b.type === "hero" ? String(b.props.image ?? "").trim() : ""))
    .find(Boolean) ?? "";

// The artist name and look from the funnel they worked on last, so a new one
// starts out matching. Nothing made yet: the name they use in Artist OS.
export async function lastUsed(): Promise<{ artist: string; photo: string; look: Partial<Theme> | null }> {
  // The name may be missing from the last one (a links page has none), so look a few back.
  const drafts = (await Promise.all((await listMyFunnels()).slice(0, 4).map((f) => loadDraft(f.id)))).flatMap((d) => (d ? [d.funnel] : []));
  const known = async () => (await joined())?.menu.name ?? "";
  if (drafts.length === 0) return { artist: await known(), photo: "", look: null };
  const { background, surface, text, muted, accent, accentText, radius, headingFont, bodyFont } = drafts[0].theme;
  return {
    artist: artistIn(drafts) || (await known()),
    photo: photoIn(drafts),
    look: { background, surface, text, muted, accent, accentText, radius, headingFont, bodyFont },
  };
}

// If this code goes online before database update 0020, everyone is still on the
// first artist's site, and their pages keep working.
const NOT_YET = "PGRST202"; // no such function
const BEFORE: Address = { handle: null, host: null, site: true };

// Where the signed-in artist's pages are. The first time, it makes their link
// name from the name given (or the one they send emails as).
export async function myAddress(name?: string): Promise<Address> {
  await io();
  const { data, error } = await (await createClient()).rpc("my_address", { p_name: name || null });
  if (error?.code === NOT_YET) return BEFORE;
  if (error) throw new Error(`address: ${error.code}`);
  return data as Address;
}

// Someone who made a funnel before typing their name got a stand-in link name
// ("artist-3e34fe"). Once their name is known, they get it. Links with the old
// one keep working, and a name they picked themself is never touched.
export async function nameTheirLink(funnel: Funnel): Promise<Address> {
  const name = artistIn([funnel]);
  const now = await myAddress(name);
  const wanted = slugify(name).slice(0, 30).replace(/-+$/, "");
  // slugify says "page" when a name has no letters we can use in an address.
  if (!name || wanted === "page" || now.site || !/^artist-[0-9a-f]{6}$/.test(now.handle ?? "") || wanted.length < 2) return now;
  const db = await createClient();
  for (const handle of [wanted, `${wanted}-music`, `${wanted}-2`, `${wanted}-3`]) {
    const { data, error } = await db.rpc("set_handle", { p_handle: handle });
    if (data === "saved") return { ...now, handle };
    if (error || data !== "taken") break; // the stand-in still works
  }
  return now;
}

export const myRoot = async () => pageRoot(await myAddress());

const withTheme = (f: Funnel, slug: string): Funnel => ({ ...f, slug, theme: { ...DEFAULT_THEME, ...f.theme } });

// The signed-in artist's own funnel, as it is live.
export async function loadMyLive(funnelId: string): Promise<Funnel | null> {
  return (await loadDraft(funnelId))?.live ?? null;
}

// What's at an address, for visitors: a live funnel, or with no slug the
// artist's newest one. `address` is where that artist's pages are now, which may
// not be where this visitor looked. Null: nobody has this address.
export type Found = { funnel: Funnel | null; address: Address };

export async function loadPage(at: Where, slug: string | null): Promise<Found | null> {
  await io();
  if (slug !== null && !/^[a-z0-9-]{2,60}$/.test(slug)) return null;
  const supabase = createPublicClient();
  const { data, error } = await supabase.rpc("page_at", { p_slug: slug, p_handle: at.handle ?? null, p_host: at.host ?? null });
  if (error?.code === NOT_YET && slug && !at.handle && !at.host) {
    const { data: f } = await supabase.rpc("get_published_funnel", { p_slug: slug });
    return f && { funnel: withTheme(f as Funnel, slug), address: BEFORE };
  }
  if (error) throw new Error(`page: ${error.code}`);
  if (!data) return null;
  const { funnel, slug: now, address } = data as { funnel: Funnel | null; slug: string; address: Address };
  // The snapshot keeps the address it was published with. If the artist has
  // changed it since, the page's own links must use the current one.
  return { funnel: funnel && withTheme(funnel, now), address };
}
