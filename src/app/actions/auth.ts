"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { createClient as createSupabaseClient } from "@supabase/supabase-js";
import { dropMenu, joined } from "@/lib/artist-os/joined";
import { makeTheirOutPass, passSecret } from "@/lib/artist-os/pass";
import { createClient } from "@/lib/supabase/server";

export type SignInState = { sent?: string; error?: string };

// Sends a magic link. The link comes back to /auth/callback on this site.
export async function sendMagicLink(_prev: SignInState, form: FormData): Promise<SignInState> {
  const email = String(form.get("email") ?? "").trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254) return { error: "Check your email address." };

  const h = await headers();
  const origin = h.get("origin") ?? `http://${h.get("host")}`;
  // A link that works wherever it's opened (asked for on the computer, opened
  // in the phone's Gmail app, and so on). The default kind only works in the
  // browser that asked for it. The sign-in arrives after the # in the link,
  // which /auth/callback passes on to /auth/finish to save.
  const sender = createSupabaseClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
    auth: { flowType: "implicit", persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
  const { error } = await sender.auth.signInWithOtp({ email, options: { emailRedirectTo: `${origin}/auth/callback` } });
  if (error) return { error: error.status === 429 ? "Too many tries. Wait a minute, then try again." : "Couldn't send the link. Try again." };
  return { sent: email };
}

export async function signOut() {
  const supabase = await createClient();
  await supabase.auth.signOut();
  // One Sign out for both: whoever came in from Artist OS goes back past it.
  const from = await joined();
  const secret = passSecret(process.env.ARTIST_OS_SIGN_IN_SECRET);
  await dropMenu();
  if (from && secret) redirect(`${from.menu.home}/auth/sign-out?pass=${await makeTheirOutPass(from.artistOsUserId, secret)}`);
  redirect("/login");
}
