import { randomBytes } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { mayUseBuilder } from "./access.ts";
import { readPass } from "./pass.ts";

// Turns a pass into a signed-in session. No Next imports, so the tests run
// this same code against the local database.
//
// Privacy: never log the pass, an email or the secret. `log` only gets the
// name of the step and an error code.

export type StopReason = "off" | "bad" | "expired" | "used" | "unconfirmed" | "clash" | "plan" | "error";
export type EnterResult =
  | { status: "ok" }
  | { status: "switch"; current: string; next: string } // someone else is signed in: ask first
  | { status: "stop"; reason: StopReason };

type Claim = {
  status: "ok" | "create" | "switch" | "used" | "unconfirmed" | "clash";
  user_id?: string;
  email?: string;
  email_confirmed?: boolean;
};

type Options = {
  token: string;
  secret: Uint8Array | null;
  admin: SupabaseClient | null; // service role
  session: SupabaseClient; // this browser's session (cookies)
  switchOk: boolean;
  log?: (step: string, code?: string) => void;
};

export async function enterFromArtistOs({ token, secret, admin, session, switchOk, log = () => {} }: Options): Promise<EnterResult> {
  const stop = (reason: StopReason): EnterResult => ({ status: "stop", reason });
  const failed = (step: string, code?: string) => {
    log(step, code);
    return stop("error");
  };
  if (!secret) return stop("off");
  if (!admin) return failed("no service key");

  const read = await readPass(token, secret);
  if ("problem" in read) return stop(read.problem);
  const { pass } = read;

  if (!(await mayUseBuilder(pass.artistOsUserId))) return stop("plan");

  const {
    data: { user: current },
  } = await session.auth.getUser();

  const { data, error } = await admin.rpc("claim_artist_os_pass", {
    p_pass_id: pass.passId,
    p_expires_at: pass.expiresAt.toISOString(),
    p_artist_os_user_id: pass.artistOsUserId,
    p_email: pass.email,
    p_email_confirmed: pass.emailConfirmed,
    p_current_user_id: current?.id ?? null,
    p_switch_ok: switchOk,
  });
  if (error) return failed("claim", error.code);
  const claim = data as Claim;

  if (claim.status === "switch") return { status: "switch", current: current?.email ?? "another account", next: claim.email ?? pass.email };
  if (claim.status === "used" || claim.status === "unconfirmed" || claim.status === "clash") return stop(claim.status);

  let userId = claim.user_id;
  let email = claim.email;
  if (claim.status === "create") {
    const made = await admin.auth.admin.createUser({ email: pass.email, email_confirm: true });
    if (made.error) return failed("create", made.error.code);
    userId = made.data.user.id;
    email = pass.email;
    const link = await admin.from("artist_os_links").insert({ user_id: userId, artist_os_user_id: pass.artistOsUserId });
    if (link.error) {
      // Another pass for the same artist may have linked this account already.
      const { data: row } = await admin.from("artist_os_links").select("user_id").eq("artist_os_user_id", pass.artistOsUserId).maybeSingle();
      if (row?.user_id !== userId) return failed("link", link.error.code);
    }
    // Only a label, so a failure here doesn't stop the sign-in.
    if (pass.name) {
      const named = await admin.from("profiles").update({ display_name: pass.name }).eq("user_id", userId);
      if (named.error) log("name", named.error.code);
    }
  } else if (userId && !claim.email_confirmed) {
    // Nobody ever proved they own this account's email, so whoever made it may
    // have set a password on it. Replace that before the artist moves in.
    const reset = await admin.auth.admin.updateUserById(userId, { password: `Aa1!${randomBytes(32).toString("base64url")}`, email_confirm: true });
    if (reset.error) return failed("reset", reset.error.code);
  }
  if (!userId || !email) return failed("no account");

  if (current?.id === userId) return { status: "ok" }; // already signed in as them

  // A one-time token made and used on the server: no email is sent.
  const made = await admin.auth.admin.generateLink({ type: "magiclink", email });
  if (made.error || !made.data.properties?.hashed_token) return failed("token", made.error?.code);
  if (current) await session.auth.signOut({ scope: "local" });
  const signedIn = await session.auth.verifyOtp({ token_hash: made.data.properties.hashed_token, type: "magiclink" });
  if (signedIn.error) return failed("sign in", signedIn.error.code);
  if (signedIn.data.user?.id !== userId) {
    await session.auth.signOut({ scope: "local" });
    return failed("wrong account");
  }
  return { status: "ok" };
}
