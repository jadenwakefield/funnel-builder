// The one interface the funnel uses for physical orders. Printful is the
// first provider (printful.ts); a Shopify store, or a Printful store behind
// Shopify, is another file that implements this, picked in index.ts. Nothing
// else in the funnel knows which printer it's talking to.

export type Recipient = {
  name: string;
  line1: string;
  line2: string;
  city: string;
  state: string; // region code as Stripe gives it ("VIC", "CA"); may be empty
  postalCode: string;
  countryCode: string; // ISO 3166-1 alpha-2, upper case
  email: string;
  phone: string;
};

// `ref` is the provider's own id for what to send (Printful: store variant id).
export type FulfilmentItem = { ref: string; quantity: number };

export type ShippingQuote = { methodId: string; name: string; cents: number; currency: "usd" };

export type FulfilmentOrder = { id: string; status: string };

export interface FulfilmentProvider {
  readonly name: string;
  // The real shipping cost to this address (cheapest method), in US cents.
  quoteShipping(recipient: Recipient, items: FulfilmentItem[]): Promise<ShippingQuote>;
  // Must be safe to call twice with the same externalId: the second call
  // returns the order the first one made instead of making another.
  createOrder(input: { externalId: string; recipient: Recipient; items: FulfilmentItem[]; shippingMethod: string }): Promise<FulfilmentOrder>;
}
