"use server";

// Funnel writes. Every call acts as the signed-in user (RLS applies), and the
// artist id is never taken from the browser: the database fills it from the
// session (auth.uid()).

import { loadDraft, nameTheirLink } from "@/lib/funnels";
import { pageRoot, RESERVED_ADDRESSES } from "@/lib/site";
import { blankEmail, cleanEmails } from "@/lib/mail/sequence";
import { createClient } from "@/lib/supabase/server";
import { newStepId } from "@/lib/tree";
import type { Funnel } from "@/lib/types";
import { DEFAULT_THEME } from "@/editor/theme";

type Result<T = object> = ({ ok: true } & T) | { ok: false; error: string };

const SLUG = /^[a-z0-9]+(-[a-z0-9]+)*$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MAX_BYTES = 1_000_000; // a whole draft, as JSON

type Doc = { name: string; slug: string; theme: object; steps: { id: string; name: string; slug: string; type: "page"; blocks: unknown[] }[] };

// Checks the shape the database expects and returns only those fields, so
// nothing extra from the browser is stored.
function cleanDoc(f: Funnel): { doc: Doc } | { error: string } {
  if (!f || typeof f !== "object" || !Array.isArray(f.steps)) return { error: "That draft didn't look right." };
  const name = String(f.name ?? "").trim();
  if (!name || name.length > 120) return { error: "Give the funnel a name (up to 120 characters)." };
  if (!SLUG.test(f.slug ?? "") || f.slug.length < 2 || f.slug.length > 60) {
    return { error: "The funnel's web address can only use a to z, 0 to 9 and dashes." };
  }
  if (RESERVED_ADDRESSES.includes(f.slug)) return { error: `"${f.slug}" is used for something else. Pick another web address.` };
  if (f.steps.length === 0 || f.steps.length > 50) return { error: "A funnel needs between 1 and 50 pages." };
  const seen = new Set<string>();
  const steps: Doc["steps"] = [];
  for (const s of f.steps) {
    if (!UUID.test(s.id ?? "")) return { error: "A page is missing its id. Reload the editor." };
    const stepName = String(s.name ?? "").trim();
    if (!stepName || stepName.length > 120) return { error: "Every page needs a name." };
    if (!SLUG.test(s.slug ?? "") || s.slug.length > 60) return { error: `The address of "${stepName}" can only use a to z, 0 to 9 and dashes.` };
    if (seen.has(s.slug)) return { error: `Two pages use the address "${s.slug}". Change one of them.` };
    seen.add(s.slug);
    if (!Array.isArray(s.blocks)) return { error: "A page's blocks didn't look right." };
    steps.push({ id: s.id, name: stepName, slug: s.slug, type: "page", blocks: s.blocks });
  }
  const doc: Doc = { name, slug: f.slug, theme: f.theme ?? {}, steps };
  if (JSON.stringify(doc).length > MAX_BYTES) return { error: "This funnel is too big to save. Remove some blocks." };
  return { doc };
}

function friendly(e: { code?: string } | null): string {
  if (e?.code === "23505") return "You already have a funnel at that web address. Pick another one in Page settings.";
  if (e?.code === "28000") return "You're signed out. Sign in again to keep saving.";
  if (e?.code === "P0002") return "This funnel wasn't found.";
  return "Couldn't save. Check your connection and try again.";
}

export async function createFunnel(draft: Funnel): Promise<Result<{ id: string }>> {
  const checked = cleanDoc(draft);
  if ("error" in checked) return { ok: false, error: checked.error };
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { ok: false, error: "You're signed out. Sign in again." };

  // Their link name comes from the artist on their first funnel (it can be changed in Settings).
  await nameTheirLink(draft);
  // They have one funnel at each web address, so add a short ending if it's used.
  for (let attempt = 0; attempt < 4; attempt++) {
    const slug = attempt === 0 ? checked.doc.slug : `${checked.doc.slug.slice(0, 52)}-${Math.random().toString(36).slice(2, 7)}`;
    const { data, error } = await supabase.from("funnels").insert({ name: checked.doc.name, slug }).select("id").single();
    if (error?.code === "23505") continue;
    if (error || !data) return { ok: false, error: friendly(error) };
    const save = await supabase.rpc("save_funnel_draft", { p_funnel_id: data.id, p_doc: { ...checked.doc, slug } });
    if (save.error) {
      await supabase.from("funnels").delete().eq("id", data.id);
      return { ok: false, error: friendly(save.error) };
    }
    return { ok: true, id: data.id };
  }
  return { ok: false, error: "Couldn't find a free web address. Try again." };
}

// A new draft funnel with the same pages, look and blocks, at a new address
// ("{address}-copy", or with a short ending if that's taken). Nothing goes
// live until it's published. Page ids are new (they're database keys); links
// between pages are pointed at the new ids. Block ids stay as they are, so
// unlock rules that name a block still work (they only need to be unique
// within one funnel).
export async function duplicateFunnel(funnelId: string): Promise<Result<{ id: string }>> {
  if (!UUID.test(funnelId)) return { ok: false, error: "This funnel wasn't found." };
  const found = await loadDraft(funnelId);
  if (!found) return { ok: false, error: "This funnel wasn't found." };
  const src = found.funnel;
  let json = JSON.stringify(src.steps);
  for (const s of src.steps) json = json.replaceAll(s.id, newStepId());
  const base = `${src.slug.slice(0, 55)}-copy`;
  const made = await createFunnel({ ...src, name: `${src.name} (copy)`.slice(0, 120), slug: base, steps: JSON.parse(json) });
  if (!made.ok) return made;
  // Its email sequence comes too, switched off. If that part fails, the pages are still copied.
  const supabase = await createClient();
  const { data: seq } = await supabase.from("email_sequences").select("draft").eq("funnel_id", funnelId).maybeSingle();
  const emails = cleanEmails(seq?.draft) ?? [];
  if (emails.length) await supabase.rpc("email_sequence_save", { p_funnel_id: made.id, p_emails: emails.map((e) => ({ ...e, id: blankEmail().id })), p_version: 0 });
  return made;
}

export async function saveDraft(funnelId: string, draft: Funnel): Promise<Result> {
  if (!UUID.test(funnelId)) return { ok: false, error: "This funnel wasn't found." };
  const checked = cleanDoc(draft);
  if ("error" in checked) return { ok: false, error: checked.error };
  const supabase = await createClient();
  const { error } = await supabase.rpc("save_funnel_draft", { p_funnel_id: funnelId, p_doc: checked.doc });
  return error ? { ok: false, error: friendly(error) } : { ok: true };
}

export type Version = { id: string; publishedAt: string; funnel: Funnel };

// The last 20 times this funnel went live (RLS: the artist's own only).
export async function listVersions(funnelId: string): Promise<Result<{ versions: Version[] }>> {
  if (!UUID.test(funnelId)) return { ok: false, error: "This funnel wasn't found." };
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("funnel_versions")
    .select("id, published_at, content")
    .eq("funnel_id", funnelId)
    .order("published_at", { ascending: false })
    .limit(20);
  if (error) return { ok: false, error: "Couldn't load your versions. Try again." };
  return {
    ok: true,
    versions: data.map((v) => {
      const f = v.content as Funnel;
      return { id: v.id, publishedAt: v.published_at, funnel: { ...f, theme: { ...DEFAULT_THEME, ...f.theme } } };
    }),
  };
}

export async function publishFunnel(funnelId: string, draft: Funnel): Promise<Result<{ slug: string; root: string; publishedAt: string }>> {
  // Save first, so what goes live is exactly what's on screen.
  const saved = await saveDraft(funnelId, draft);
  if (!saved.ok) return saved;
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("publish_funnel", { p_funnel_id: funnelId });
  if (error) return { ok: false, error: error.code === "P0002" ? "This funnel wasn't found." : "Couldn't publish. Try again." };
  return { ok: true, slug: draft.slug, root: pageRoot(await nameTheirLink(draft)), publishedAt: String(data) };
}
