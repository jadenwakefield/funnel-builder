"use server";

import { createClient as createSupabaseClient } from "@supabase/supabase-js";
import { refresh } from "next/cache";
import { headers } from "next/headers";
import { EMAIL } from "@/lib/consent";
import { createClient } from "@/lib/supabase/server";

// The Account buttons on the Settings page. The artist always comes from the
// session, never from the form.

export type AccountState = { ok?: string; error?: string; sent?: boolean };

const PROBLEMS: Record<string, string> = {
  email_exists: "That email already has its own account here. Use a different one.",
  email_address_invalid: "Check that email address.",
  email_address_not_authorized: "This builder can't send sign-in emails to that address yet. Nothing has changed.",
  over_email_send_rate_limit: "Too many tries. Wait a while, then try again.",
  over_request_rate_limit: "Too many tries. Wait a while, then try again.",
};

// Asks Supabase to change the sign-in email. Nothing changes until the links in
// both inboxes, old and new, have been pressed.
export async function changeEmail(_prev: AccountState, form: FormData): Promise<AccountState> {
  const email = String(form.get("email") ?? "").trim().toLowerCase();
  if (!EMAIL.test(email) || email.length > 254) return { error: "Check that email address." };

  const mine = await createClient();
  const {
    data: { user },
  } = await mine.auth.getUser();
  const {
    data: { session },
  } = await mine.auth.getSession();
  if (!user || !session) return { error: "Sign in again first." };
  if (email === user.email?.toLowerCase()) return { error: "That's the email you already sign in with." };

  // The kind of link that works on any device, as in sendMagicLink.
  const h = await headers();
  const origin = h.get("origin") ?? `http://${h.get("host")}`;
  const sender = createSupabaseClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
    auth: { flowType: "implicit", persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
  const signedIn = await sender.auth.setSession({ access_token: session.access_token, refresh_token: session.refresh_token });
  if (signedIn.error) return { error: "Sign in again first." };
  const { error } = await sender.auth.updateUser({ email }, { emailRedirectTo: `${origin}/auth/callback` });
  if (error) {
    console.error(JSON.stringify({ scope: "account", event: "email_change_failed", code: error.code }));
    return { error: PROBLEMS[error.code ?? ""] ?? "That didn't work. Nothing has changed. Try again." };
  }
  refresh();
  return { sent: true };
}

export async function signOutOthers(): Promise<AccountState> {
  const { error } = await (await createClient()).auth.signOut({ scope: "others" });
  return error ? { error: "That didn't work. Try again." } : { ok: "Done. You're only signed in here now." };
}
