import type { EmailOtpType } from "@supabase/supabase-js";
import { NextResponse } from "next/server";
import { dropMenu } from "@/lib/artist-os/joined";
import { createClient } from "@/lib/supabase/server";

// The magic link lands here, in one of three ways:
//   #access_token=…&refresh_token=…  our sign-in emails (works on any device).
//                             The browser never sends the part after #, so we
//                             send it on to /auth/finish, which keeps the #
//                             and posts the tokens back here (POST below).
//   ?token_hash=…&type=email  a custom email template, if one is set up later
//   ?code=…                   Supabase's default kind of link
export async function GET(request: Request) {
  const { searchParams, origin } = new URL(request.url);
  const tokenHash = searchParams.get("token_hash");
  const type = searchParams.get("type") as EmailOtpType | null;
  const code = searchParams.get("code");

  if (tokenHash && type) {
    const supabase = await createClient();
    const { error } = await supabase.auth.verifyOtp({ token_hash: tokenHash, type });
    if (!error && type !== "email_change") await dropMenu(); // not in from Artist OS this time
    return NextResponse.redirect(error ? `${origin}/login?error=link` : `${origin}/`);
  }
  if (code) {
    const supabase = await createClient();
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (!error) await dropMenu();
    return NextResponse.redirect(error ? `${origin}/login?error=link` : `${origin}/`);
  }
  // Browsers keep the # part across this redirect.
  return NextResponse.redirect(`${origin}/auth/finish`);
}

// /auth/finish posts the tokens from the link. setSession checks them with
// Supabase before saving the sign-in cookies.
export async function POST(request: Request) {
  const body = (await request.json().catch(() => null)) as { access_token?: unknown; refresh_token?: unknown } | null;
  const access_token = typeof body?.access_token === "string" ? body.access_token : "";
  const refresh_token = typeof body?.refresh_token === "string" ? body.refresh_token : "";
  if (!access_token || !refresh_token) return new Response(null, { status: 400 });
  const supabase = await createClient();
  const { data: was } = await supabase.auth.getUser();
  const { data: now, error } = await supabase.auth.setSession({ access_token, refresh_token });
  // Someone else, or signed out before: not in from Artist OS this time. (A
  // changed email comes through here too, and that's still them.)
  if (!error && now.user?.id !== was.user?.id) await dropMenu();
  return new Response(null, { status: error ? 401 : 204 });
}
