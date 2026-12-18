// Money for the /unlock funnel. Everything is whole cents (integers) so no
// sum ever drifts. Pure: no imports, so the tests run with plain Node.

export const CURRENCY = "usd";

// "9", "9.5", "9.50" → 900, 950, 950. Anything else (signs, symbols, commas,
// three decimals, exponents) → null, so a typo in a price setting is caught
// instead of charging the wrong amount.
export function dollarsToCents(v: string): number | null {
  const m = /^(\d{1,6})(?:\.(\d{1,2}))?$/.exec(v.trim());
  if (!m) return null;
  return Number(m[1]) * 100 + Number((m[2] ?? "0").padEnd(2, "0"));
}

// Printful sends rates as strings ("13.60"). Same rules as a price.
export function rateToCents(rate: string): number | null {
  return dollarsToCents(rate);
}

export type Totals = { shippingCents: number; handlingCents: number; bump: boolean; bumpCents: number };

export function orderTotal(t: Totals): number {
  for (const n of [t.shippingCents, t.handlingCents, t.bumpCents]) {
    if (!Number.isInteger(n) || n < 0) throw new Error(`Bad amount: ${n}`);
  }
  return t.shippingCents + t.handlingCents + (t.bump ? t.bumpCents : 0);
}

export function formatMoney(cents: number): string {
  return `US$${(cents / 100).toFixed(2)}`;
}

// The one-click upsell may be charged only after the tripwire is paid, and
// only once. "requires_action" means the bank asked the buyer to approve it,
// so pressing again (which brings up the bank's check) is allowed.
export function otoChargeable(o: { status: string; oto_status: string | null }): boolean {
  return o.status === "paid" && (o.oto_status === null || o.oto_status === "requires_action");
}
