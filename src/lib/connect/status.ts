// Stripe Connect rules for the Connections page. Pure: no imports, so the
// tests run with plain Node (npm run test:unlock).

export type StripeState = "none" | "needs_details" | "connected";

export type SavedStripe = {
  stripe_account_id: string | null;
  stripe_charges_enabled: boolean;
  stripe_details_submitted: boolean;
};

// "Connected" only once Stripe lets the account take payments. Coming back
// from onboarding isn't enough: Stripe may still want details.
export function stripeState(row: SavedStripe | null): StripeState {
  if (!row?.stripe_account_id) return "none";
  return row.stripe_charges_enabled ? "connected" : "needs_details";
}

export const ACCOUNT_ID = /^acct_[A-Za-z0-9]+$/;

// The Standard-style account, written with controller properties (Stripe's
// replacement for type: 'standard'): the artist has the full Stripe
// Dashboard, pays Stripe's fees, Stripe covers losses and collects their
// details. Jaden takes no cut, so nothing here sets platform fees.
export const STANDARD_CONTROLLER = {
  stripe_dashboard: { type: "full" },
  fees: { payer: "account" },
  losses: { payments: "stripe" },
  requirement_collection: "stripe",
} as const;

// The platform's secret key. Live keys only with UNLOCK_LIVE=yes, the same
// switch as the /unlock funnel. Returns what's wrong, or null.
export function platformKeyProblem(key: string, liveSwitch: string): string | null {
  if (!key) return "STRIPE_SECRET_KEY is missing";
  if (!/^(sk|rk)_(test|live)_/.test(key)) return "STRIPE_SECRET_KEY must start with sk_test_ or sk_live_";
  if (key.includes("_live_") && liveSwitch !== "yes") return "Live Stripe keys are set but UNLOCK_LIVE isn't 'yes'";
  return null;
}

// The builder's own address for Stripe to send the artist back to. Online it
// is NEXT_PUBLIC_APP_URL; on this computer, the address the request came to.
// Live mode needs https (Stripe refuses http there).
export function returnBase(appUrl: string, requestOrigin: string): string {
  return (appUrl || requestOrigin).replace(/\/+$/, "");
}
