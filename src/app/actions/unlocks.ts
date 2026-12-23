"use server";

// Offers and unlock pages. Every write acts as the signed-in artist (RLS), and
// the artist id is filled in by the database, never sent by the browser.

import { refresh, revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import type { OfferKind } from "@/unlock/flow";
import { readOffer, readPage, UUID, type Fields } from "@/unlock/forms";

export type FormState = { error?: string; saved?: number };

const storage = () => (process.env.NEXT_PUBLIC_SUPABASE_URL ?? "").replace(/\/+$/, "");
const fields =
  (fd: FormData): Fields =>
  (name) => {
    const v = fd.get(name);
    return typeof v === "string" ? v.trim() : "";
  };
const SIGNED_OUT = "You're signed out. Sign in again to keep saving.";
const FAILED = "Couldn't save. Check your connection and try again.";

async function session() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  return { supabase, user };
}

function logFail(what: string, message: string) {
  console.error(JSON.stringify({ scope: "unlock", event: what, message }));
}

export async function saveOffer(id: string | null, _prev: FormState, fd: FormData): Promise<FormState> {
  const read = readOffer(fields(fd), storage());
  if (!read.ok) return { error: read.error };
  const { supabase, user } = await session();
  if (!user) return { error: SIGNED_OUT };
  if (id) {
    if (!UUID.test(id)) return { error: "This offer wasn't found." };
    const { data, error } = await supabase
      .from("unlock_offers")
      .update({ ...read.value, updated_at: new Date().toISOString() })
      .eq("id", id)
      .select("id");
    if (error) logFail("offer_save_failed", error.message);
    if (error || !data?.length) return { error: error ? FAILED : "This offer wasn't found." };
  } else {
    const { error } = await supabase.from("unlock_offers").insert(read.value);
    if (error) {
      logFail("offer_save_failed", error.message);
      return { error: FAILED };
    }
  }
  revalidatePath("/offers");
  redirect("/offers");
}

export async function deleteOffer(id: string): Promise<void> {
  const { supabase, user } = await session();
  if (!user) redirect("/login");
  if (UUID.test(id)) {
    const { error } = await supabase.from("unlock_offers").delete().eq("id", id);
    if (error) throw new Error(`delete offer: ${error.message}`);
  }
  revalidatePath("/offers");
  redirect("/offers");
}

export async function savePage(id: string | null, _prev: FormState, fd: FormData): Promise<FormState> {
  const { supabase, user } = await session();
  if (!user) return { error: SIGNED_OUT };
  const mine = await supabase.from("unlock_offers").select("id, kind");
  if (mine.error) return { error: FAILED };
  const kinds = new Map(mine.data.map((o) => [o.id as string, o.kind as OfferKind]));
  const bumps = fd.getAll("bump_offer_ids").filter((v): v is string => typeof v === "string" && !!v);
  const read = readPage(fields(fd), bumps, kinds, storage());
  if (!read.ok) return { error: read.error };

  const friendly = (e: { code?: string; message: string }) => {
    if (e.code === "23505") return "That web address is taken. Pick another one.";
    if (e.code === "23514" && !read.value.audio_url) return "This page is live, so it needs a song snippet. Add one, or take the page offline first.";
    logFail("page_save_failed", e.message);
    return FAILED;
  };
  if (id) {
    if (!UUID.test(id)) return { error: "This page wasn't found." };
    const { data, error } = await supabase
      .from("unlock_funnels")
      .update({ ...read.value, updated_at: new Date().toISOString() })
      .eq("id", id)
      .select("id");
    if (error) return { error: friendly(error) };
    if (!data.length) return { error: "This page wasn't found." };
    refresh();
    return { saved: Date.now() };
  }
  const { data, error } = await supabase.from("unlock_funnels").insert(read.value).select("id").single();
  if (error) return { error: friendly(error) };
  redirect(`/unlocks/${data.id}`);
}

// Going live is written with the service key (status isn't in the artist's own
// grants), and only for a page that belongs to them.
export async function setPageLive(id: string, live: boolean): Promise<{ error?: string }> {
  const { supabase, user } = await session();
  if (!user) return { error: SIGNED_OUT };
  if (!UUID.test(id)) return { error: "This page wasn't found." };
  const { data } = await supabase.from("unlock_funnels").select("id, audio_url").eq("id", id).maybeSingle();
  if (!data) return { error: "This page wasn't found." };
  if (live && !data.audio_url) return { error: "Add a song snippet and save before going live." };
  const admin = createAdminClient();
  if (!admin) return { error: FAILED };
  const { error } = await admin.from("unlock_funnels").update({ status: live ? "live" : "draft", updated_at: new Date().toISOString() }).eq("id", id).eq("artist_id", user.id);
  if (error) {
    logFail("page_live_failed", error.message);
    return { error: FAILED };
  }
  refresh();
  return {};
}

export async function deletePage(id: string): Promise<void> {
  const { supabase, user } = await session();
  if (!user) redirect("/login");
  if (UUID.test(id)) {
    const { error } = await supabase.from("unlock_funnels").delete().eq("id", id);
    if (error) throw new Error(`delete page: ${error.message}`);
  }
  revalidatePath("/unlocks");
  redirect("/unlocks");
}
