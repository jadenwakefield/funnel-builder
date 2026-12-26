// DEV ONLY: sign in without an email. A 404 unless running `next dev` against
// the local Supabase. It makes a real session (a magic-link token generated on
// the server and verified straight away; no email is sent), so every page and
// RLS rule behaves exactly as it does after a normal sign-in.
import { NextResponse } from "next/server";
import { createAdminClient, devSignInAllowed } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

const notFound = () => new Response("Not found", { status: 404 });

export async function POST(request: Request) {
  if (!devSignInAllowed()) return notFound();
  const form = await request.formData();
  const email = String(form.get("email") ?? "").trim().toLowerCase();
  const back = (error: string) => NextResponse.redirect(new URL(`/login?dev_error=${encodeURIComponent(error)}`, request.url), 303);
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return back("Type an email first (any address works here).");

  const admin = createAdminClient();
  if (!admin) return back("SUPABASE_SERVICE_ROLE_KEY is missing from .env.local.");
  // Makes the account if it's new, the same as a first magic link would.
  const { data, error } = await admin.auth.admin.generateLink({ type: "magiclink", email });
  if (error || !data.properties?.hashed_token) return back("Couldn't sign in. Is the local database running (npm run db:start)?");

  const supabase = await createClient();
  // A new address gets a "signup" token, which "magiclink" would refuse.
  const type = data.properties.verification_type === "signup" ? "signup" : "magiclink";
  const { error: vErr } = await supabase.auth.verifyOtp({ token_hash: data.properties.hashed_token, type });
  if (vErr) return back("Couldn't sign in. Try again.");
  return NextResponse.redirect(new URL("/", request.url), 303);
}
