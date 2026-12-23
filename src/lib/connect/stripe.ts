import "server-only";
import Stripe from "stripe";
import { ACCOUNT_ID, STANDARD_CONTROLLER, platformKeyProblem } from "./status";

// Jaden's platform account (STRIPE_SECRET_KEY) acting for artists through
// Stripe Connect. stripe-node 23 pins the API version. One client per key.
let client: Stripe | null = null;
let clientKey = "";

export type Platform = { ok: true; stripe: Stripe; live: boolean } | { ok: false; problem: string };

export function platformStripe(): Platform {
  const key = (process.env.STRIPE_SECRET_KEY ?? "").trim();
  const problem = platformKeyProblem(key, (process.env.UNLOCK_LIVE ?? "").trim());
  if (problem) {
    // The name of the problem only, never the key.
    console.error(JSON.stringify({ scope: "connect", event: "platform_key", problem }));
    return { ok: false, problem };
  }
  if (!client || clientKey !== key) {
    client = new Stripe(key, { maxNetworkRetries: 2, appInfo: { name: "jadenwakefield-funnel-builder" } });
    clientKey = key;
  }
  return { ok: true, stripe: client, live: key.includes("_live_") };
}

// A new Standard-style account for the artist (see STANDARD_CONTROLLER).
// The email only prefills Stripe's form; the artist can change it there.
export async function createArtistAccount(stripe: Stripe, artistId: string, email: string | undefined): Promise<string> {
  const account = await stripe.accounts.create({ controller: STANDARD_CONTROLLER, email, metadata: { artist_id: artistId } });
  if (!ACCOUNT_ID.test(account.id)) throw new Error("Stripe sent back an odd account id");
  return account.id;
}

// Stripe's hosted sign-up. The link works once and only for a few minutes,
// so it's made fresh each time and never stored or sent anywhere else.
export async function onboardingLink(stripe: Stripe, accountId: string, base: string): Promise<string> {
  const link = await stripe.accountLinks.create({
    account: accountId,
    type: "account_onboarding",
    refresh_url: `${base}/connections/stripe/refresh`,
    return_url: `${base}/connections/stripe/return`,
  });
  return link.url;
}

export type AccountStatus = { chargesEnabled: boolean; detailsSubmitted: boolean };

export const accountStatus = (a: Pick<Stripe.Account, "charges_enabled" | "details_submitted">): AccountStatus => ({
  chargesEnabled: !!a.charges_enabled,
  detailsSubmitted: !!a.details_submitted,
});

export { Stripe };
