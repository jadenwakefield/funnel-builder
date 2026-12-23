import "server-only";
import { platformStripe, Stripe } from "@/lib/connect/stripe";

// Everything is charged on the artist's own connected account ("direct
// charges"): the money, the customer and the saved card are theirs, and no
// platform fee is taken. Pass onAccount(...) with every Stripe call.
// Stripe docs: connect/direct-charges, connect/authentication.

export function stripe(): Stripe {
  const p = platformStripe();
  if (!p.ok) throw new Error(p.problem);
  return p.stripe;
}

export const onAccount = (account: string, idempotencyKey?: string): Stripe.RequestOptions => ({ stripeAccount: account, ...(idempotencyKey ? { idempotencyKey } : {}) });

export { Stripe };
