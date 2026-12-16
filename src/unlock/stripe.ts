import "server-only";
import Stripe from "stripe";
import type { UnlockConfig } from "./config";

// stripe-node 23 (API version pinned by the SDK). One client per key.
let client: Stripe | null = null;
let clientKey = "";

export function stripeFor(cfg: UnlockConfig): Stripe {
  if (!client || clientKey !== cfg.stripe.secretKey) {
    client = new Stripe(cfg.stripe.secretKey, { maxNetworkRetries: 2, appInfo: { name: "jadenwakefield-unlock-funnel" } });
    clientKey = cfg.stripe.secretKey;
  }
  return client;
}

export { Stripe };
