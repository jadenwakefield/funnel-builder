"use server";

import { redirect } from "next/navigation";
import { claimStripeAccount, forgetStripe, myConnection } from "@/lib/connect/store";
import { createArtistAccount, onboardingLink, platformStripe } from "@/lib/connect/stripe";
import { builderBase } from "@/app/connections/origin";

// The buttons for Stripe on the Settings page. The artist always comes from the session,
// never from the form.

// Connect Stripe, or Finish setting up: make the account if there isn't one,
// then send the artist to Stripe's own sign-up pages.
export async function connectStripe(): Promise<void> {
  const me = await myConnection();
  if (!me) redirect("/login");
  const platform = platformStripe();
  if (!platform.ok) redirect("/settings?error=setup");

  let url: string;
  try {
    const accountId = me.row?.stripe_account_id ?? (await claimStripeAccount(me.userId, await createArtistAccount(platform.stripe, me.userId, me.email)));
    url = await onboardingLink(platform.stripe, accountId, await builderBase());
  } catch (e) {
    const err = e as { type?: string; code?: string; message?: string };
    console.error(JSON.stringify({ scope: "connect", event: "connect_failed", type: err.type, code: err.code, message: err.message }));
    // A platform that hasn't switched Connect on gets an invalid request
    // that mentions Connect.
    const off = err.type === "StripeInvalidRequestError" && /connect/i.test(err.message ?? "");
    redirect(`/settings?error=${off ? "connect_off" : "stripe"}`);
  }
  redirect(url);
}

export async function disconnectStripe(): Promise<void> {
  const me = await myConnection();
  if (!me) redirect("/login");
  if (me.row?.stripe_account_id) await forgetStripe({ artistId: me.userId });
  redirect("/settings?stripe=disconnected");
}
