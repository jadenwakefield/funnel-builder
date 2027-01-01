"use server";

import { after } from "next/server";
import { revalidatePath } from "next/cache";
import { kit, kitApi, KitError } from "@/lib/kit/api";
import { kitFor, kitLog, runKit } from "@/lib/kit/run";
import { seal } from "@/lib/kit/seal";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

// The Kit buttons on the Settings page (docs/KIT.md). The artist always comes
// from the session, never from the form. The key is never sent back to a page.

export type KitState = { error?: string };

const OFF = "Kit isn't set up on this builder yet.";
const SIGN_IN = "Sign in again first.";
const DIDNT_SAVE = "That didn't save. Try again.";

async function myId(): Promise<string | null> {
  const {
    data: { user },
  } = await (await createClient()).auth.getUser();
  return user?.id ?? null;
}

const sorry = (e: unknown) => {
  const problem = e instanceof KitError ? e.problem : "down";
  if (problem === "key") return "Kit doesn't know that key. Copy it again, or make a new one.";
  if (problem === "access") return "That key isn't allowed to do enough. Make one with \"Everything except sending\".";
  return "Kit didn't answer. Try again in a minute.";
};

// Checks the key with Kit before keeping it. Nothing is synced until forms are picked.
export async function connectKit(_: KitState, data: FormData): Promise<KitState> {
  const id = await myId();
  if (!id) return { error: SIGN_IN };
  const api = kitApi(process.env);
  const db = createAdminClient();
  if (!api || !db) return { error: OFF };
  const key = String(data.get("key") ?? "").trim();
  if (!/^[\x21-\x7e]{10,300}$/.test(key)) return { error: "That doesn't look like a Kit API key. Copy it again from Kit." };

  let name: string;
  try {
    const k = kit(api, key);
    [name] = await Promise.all([k.accountName(), k.forms(), k.find("nobody@example.com")]); // each needs its own permission
  } catch (e) {
    kitLog("connect_failed", { message: (e as Error).message });
    return { error: sorry(e) };
  }
  const now = new Date().toISOString();
  // A new row, never a changed one: another key may be another Kit account, with other forms.
  await db.from("kit_links").delete().eq("artist_id", id);
  const { error } = await db.from("kit_links").insert({ artist_id: id, key_sealed: seal(key, process.env.SUPABASE_SERVICE_ROLE_KEY!, id), account_name: name, connected_at: now });
  if (error) {
    kitLog("save_failed", { code: error.code });
    return { error: DIDNT_SAVE };
  }
  revalidatePath("/settings");
  return {};
}

export async function chooseForms(_: KitState, data: FormData): Promise<KitState> {
  const id = await myId();
  if (!id) return { error: SIGN_IN };
  const db = createAdminClient();
  if (!db) return { error: OFF };
  const everyone = data.get("everyone") === "on";
  const picked = data.getAll("form").map(Number).filter(Number.isSafeInteger);
  if (!everyone && !picked.length) return { error: "Tick at least one form, or everyone." };
  if (!everyone) {
    // Only forms that are really in their Kit.
    const mine = await (await kitFor(id))?.forms().catch(() => null);
    if (!mine) return { error: sorry(null) };
    if (!picked.every((f) => mine.some((m) => m.id === f))) return { error: "One of those forms isn't in your Kit any more. Refresh the page." };
  }
  const { data: ok, error } = await db.rpc("kit_start", { p_artist: id, p_everyone: everyone, p_forms: everyone ? [] : picked });
  if (error || !ok) {
    kitLog("start_failed", { code: error?.code });
    return { error: DIDNT_SAVE };
  }
  after(() => runKit());
  revalidatePath("/settings");
  return {};
}

// Both lists stay as they are. The key is deleted.
export async function disconnectKit(): Promise<KitState> {
  const id = await myId();
  if (!id) return { error: SIGN_IN };
  const { error } = (await createAdminClient()?.from("kit_links").delete().eq("artist_id", id)) ?? { error: true };
  if (error) return { error: "That didn't work. Try again." };
  revalidatePath("/settings");
  return {};
}
