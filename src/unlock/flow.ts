// What an unlock page offers. Every offer is optional: with none, the page
// just collects emails. Pure (no imports), so it's unit tested.

export type OfferKind = "physical" | "digital" | "service";

export type Offer = {
  id: string;
  kind: OfferKind;
  name: string;
  description: string;
  price_cents: number;
  image_url: string | null;
  download_url: string | null;
  service_note: string | null;
  printful_variant_id: string | null;
  handling_cents: number;
};

export type Picks = { free: Offer | null; gift: Offer | null; bumps: Offer[]; upsell: Offer | null };

// What's working right now: the artist's Stripe, and a printer for merch.
export type Ready = { payments: boolean; printer: boolean };

export type Plan = {
  gift: Offer | null; // a free download, given for the email
  item: Offer | null; // a free physical item, the fan pays shipping
  bumps: Offer[]; // paid add-ons at the checkout
  upsell: Offer | null; // one click, after paying
  hidden: { name: string; why: string }[]; // picked, but not shown to fans yet
};

const NO_STRIPE = "Connect Stripe to take payments.";
const NO_PRINTER = "Printful isn't connected yet, so physical items can't be sent.";
const MIN_PRICE = 50; // Stripe's minimum, in cents

// Offers that can't be delivered are left out rather than breaking the page,
// so the email form always works.
export function planOffers(p: Picks, ready: Ready): Plan {
  const hidden: Plan["hidden"] = [];
  const canSell = (o: Offer): boolean => {
    const why = !ready.payments ? NO_STRIPE : o.kind === "physical" && !ready.printer ? NO_PRINTER : null;
    if (why) hidden.push({ name: o.name, why });
    return !why;
  };
  const hasPrice = (o: Offer): boolean => {
    if (o.price_cents >= MIN_PRICE) return true;
    hidden.push({ name: o.name, why: "Give it a price to sell it here." });
    return false;
  };

  const gift = p.free?.kind === "digital" ? p.free : p.free?.kind === "physical" && p.gift?.kind === "digital" ? p.gift : null;
  const item = p.free?.kind === "physical" && canSell(p.free) ? p.free : null;
  const bumps = p.bumps.filter((o) => hasPrice(o) && canSell(o));

  let upsell: Offer | null = null;
  if (p.upsell) {
    if (p.upsell.kind === "physical") hidden.push({ name: p.upsell.name, why: "The one-click upsell can be a download or a service, not a physical item." });
    else if (!item && !bumps.length) hidden.push({ name: p.upsell.name, why: "The upsell shows after a payment, so it needs a paid add-on or a physical free item first." });
    else if (hasPrice(p.upsell) && canSell(p.upsell)) upsell = p.upsell;
  }
  return { gift, item, bumps, upsell, hidden };
}

export const hasCheckout = (p: Pick<Plan, "item" | "bumps">): boolean => !!p.item || p.bumps.length > 0;

// The steps shown along the top, for this page's offers.
export function stepNames(p: Pick<Plan, "item" | "bumps" | "upsell">): string[] {
  if (!hasCheckout(p)) return ["Listen", "Join"];
  return ["Listen", "Unlock", "Claim", ...(p.upsell ? ["Bonus"] : []), "Done"];
}

// One line of an order, copied from the offer when it's bought.
export type OrderItem = {
  id: string;
  role: "free" | "bump";
  kind: OfferKind;
  name: string;
  cents: number; // what the buyer pays for it (0 for the free item)
  handling_cents: number;
  download_url: string | null;
  service_note: string | null;
  printful_variant_id: string | null;
};
export type OrderUpsell = Pick<Offer, "id" | "kind" | "name" | "description" | "image_url" | "download_url" | "service_note"> & { cents: number };

export type Cart = { items: OrderItem[]; itemsCents: number; handlingCents: number; needsShipping: boolean };

const line = (o: Offer, role: OrderItem["role"]): OrderItem => ({
  id: o.id,
  role,
  kind: o.kind,
  name: o.name,
  cents: role === "free" ? 0 : o.price_cents,
  handling_cents: o.kind === "physical" ? o.handling_cents : 0,
  download_url: o.download_url,
  service_note: o.service_note,
  printful_variant_id: o.printful_variant_id,
});

// The free item (always, if there is one) plus the add-ons ticked. Null if an
// add-on isn't on the page any more, or there's nothing to pay for.
export function buildCart(plan: Pick<Plan, "item" | "bumps">, bumpIds: string[]): Cart | null {
  const picked = plan.bumps.filter((b) => bumpIds.includes(b.id));
  if (picked.length !== new Set(bumpIds).size) return null;
  const items = [...(plan.item ? [line(plan.item, "free")] : []), ...picked.map((b) => line(b, "bump"))];
  if (!items.length) return null;
  return {
    items,
    itemsCents: items.reduce((n, i) => n + i.cents, 0),
    handlingCents: items.reduce((n, i) => n + i.handling_cents, 0),
    needsShipping: items.some((i) => i.kind === "physical"),
  };
}

export const orderUpsell = (o: Offer): OrderUpsell => ({
  id: o.id,
  kind: o.kind,
  name: o.name,
  description: o.description,
  image_url: o.image_url,
  download_url: o.download_url,
  service_note: o.service_note,
  cents: o.price_cents,
});
