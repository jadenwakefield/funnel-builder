import "server-only";
import { io } from "next/cache";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import type { SavedStripe } from "./status";
import type { AccountStatus } from "./stripe";

// artist_connections (supabase/migrations/0005). Reads for the page go
// through the artist's own session (RLS: their row only). Writes use the
// service key, because the account id must come from Stripe.

export type Connection = SavedStripe & { artist_id: string; stripe_connected_at: string | null };

const COLUMNS = "artist_id, stripe_account_id, stripe_charges_enabled, stripe_details_submitted, stripe_connected_at";

function admin() {
  const c = createAdminClient();
  if (!c) throw new Error("SUPABASE_SERVICE_ROLE_KEY is missing");
  return c;
}

// The signed-in artist and their row (null if they've never connected).
export async function myConnection(): Promise<{ userId: string; email: string | undefined; newEmail: string | undefined; row: Connection | null } | null> {
  // The Supabase client reads the clock: a per-request read, never prerendered.
  await io();
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return null;
  const { data, error } = await supabase.from("artist_connections").select(COLUMNS).eq("artist_id", user.id).maybeSingle();
  if (error) throw new Error(`connection: ${error.message}`);
  return { userId: user.id, email: user.email, newEmail: user.new_email, row: data as Connection | null };
}

// Saves a new account only if the artist has none yet, and returns the one
// that's saved. Two quick clicks can't leave the artist with two accounts
// on file: the second one loses and the first is used.
export async function claimStripeAccount(artistId: string, accountId: string): Promise<string> {
  const db = admin();
  const ins = await db.from("artist_connections").upsert({ artist_id: artistId }, { onConflict: "artist_id", ignoreDuplicates: true });
  if (ins.error) throw new Error(`connection row: ${ins.error.message}`);
  const now = new Date().toISOString();
  const upd = await db
    .from("artist_connections")
    .update({ stripe_account_id: accountId, stripe_charges_enabled: false, stripe_details_submitted: false, stripe_connected_at: now, updated_at: now })
    .eq("artist_id", artistId)
    .is("stripe_account_id", null)
    .select("stripe_account_id");
  if (upd.error) throw new Error(`save account: ${upd.error.message}`);
  if ((upd.data ?? []).length) return accountId;
  const cur = await db.from("artist_connections").select("stripe_account_id").eq("artist_id", artistId).single();
  if (cur.error || !cur.data?.stripe_account_id) throw new Error("save account: no account on file");
  return cur.data.stripe_account_id as string;
}

// From the return page, the Settings page and the Connect webhook.
export async function saveStripeStatus(accountId: string, s: AccountStatus): Promise<void> {
  const { error } = await admin()
    .from("artist_connections")
    .update({ stripe_charges_enabled: s.chargesEnabled, stripe_details_submitted: s.detailsSubmitted, updated_at: new Date().toISOString() })
    .eq("stripe_account_id", accountId);
  if (error) throw new Error(`save status: ${error.message}`);
}

// Disconnect: the builder forgets the account. The Stripe account itself
// stays the artist's, with its money and history.
export async function forgetStripe(by: { artistId: string } | { accountId: string }): Promise<void> {
  const q = admin()
    .from("artist_connections")
    .update({ stripe_account_id: null, stripe_charges_enabled: false, stripe_details_submitted: false, stripe_connected_at: null, updated_at: new Date().toISOString() });
  const { error } = await ("artistId" in by ? q.eq("artist_id", by.artistId) : q.eq("stripe_account_id", by.accountId));
  if (error) throw new Error(`forget account: ${error.message}`);
}
