import { test } from "node:test";
import assert from "node:assert/strict";
import { buildCart, hasCheckout, planOffers, stepNames, type Offer, type OfferKind } from "../flow.ts";
import { consentText, listenCopy } from "../copy.ts";

const offer = (id: string, kind: OfferKind, price_cents = 0, handling_cents = 0): Offer => ({
  id,
  kind,
  name: id,
  description: "",
  price_cents,
  image_url: null,
  download_url: kind === "digital" ? "https://x.test/f.zip" : null,
  service_note: kind === "service" ? "I'll email you" : null,
  printful_variant_id: null,
  handling_cents,
});
const none = { free: null, gift: null, bumps: [], upsell: null };
const ready = { payments: true, printer: true };
const pdf = offer("pdf", "digital");
const shirt = offer("shirt", "physical", 2500, 200);
const pack = offer("pack", "digital", 900);
const call = offer("call", "service", 5000);

test("no offer at all: just listen and join", () => {
  const p = planOffers(none, { payments: false, printer: false });
  assert.deepEqual([p.gift, p.item, p.bumps, p.upsell, p.hidden], [null, null, [], null, []]);
  assert.equal(hasCheckout(p), false);
  assert.deepEqual(stepNames(p), ["Listen", "Join"]);
});

test("a free download is the email gift and needs no Stripe", () => {
  const p = planOffers({ ...none, free: pdf }, { payments: false, printer: false });
  assert.equal(p.gift, pdf);
  assert.equal(hasCheckout(p), false);
});

test("a free physical item needs Stripe and a printer; its extra gift always works", () => {
  const picks = { ...none, free: shirt, gift: pdf };
  assert.equal(planOffers(picks, ready).item, shirt);
  for (const r of [
    { payments: false, printer: true },
    { payments: true, printer: false },
  ]) {
    const p = planOffers(picks, r);
    assert.equal(p.item, null);
    assert.equal(p.gift, pdf);
    assert.equal(p.hidden.length, 1);
  }
});

test("paid extras are hidden, with a reason, until Stripe is connected", () => {
  const p = planOffers({ ...none, bumps: [pack], upsell: call }, { payments: false, printer: false });
  assert.deepEqual(p.bumps, []);
  assert.equal(p.upsell, null);
  assert.deepEqual(p.hidden.map((h) => h.name), ["pack", "call"]);
});

test("the upsell needs something paid first, a price, and can't be physical", () => {
  assert.equal(planOffers({ ...none, upsell: call }, ready).upsell, null);
  assert.equal(planOffers({ ...none, bumps: [pack], upsell: call }, ready).upsell, call);
  assert.equal(planOffers({ ...none, bumps: [pack], upsell: shirt }, ready).upsell, null);
  assert.equal(planOffers({ ...none, bumps: [pack], upsell: pdf }, ready).upsell, null);
});

test("the cart: free item always, add-ons at their price, address only for physical", () => {
  const c = buildCart(planOffers({ ...none, free: shirt, bumps: [pack] }, ready), ["pack"])!;
  assert.deepEqual([c.itemsCents, c.handlingCents, c.needsShipping, c.items.length], [900, 200, true, 2]);
  assert.equal(c.items[0].cents, 0); // free, whatever its usual price
  const d = buildCart(planOffers({ ...none, free: pdf, bumps: [pack] }, ready), ["pack"])!;
  assert.deepEqual([d.itemsCents, d.needsShipping], [900, false]);
});

test("the cart refuses an add-on that isn't on the page, and an empty order", () => {
  const p = planOffers({ ...none, bumps: [pack] }, ready);
  assert.equal(buildCart(p, ["call"]), null);
  assert.equal(buildCart(p, []), null);
});

test("the page never promises a gift that isn't there", () => {
  const c = listenCopy({ artist: "Jaden", seconds: 30, gift: null, item: null });
  assert.doesNotMatch(Object.values(c).join(" "), /gift|free|unlock/i);
  assert.equal(c.button, "Join the list");
  assert.match(consentText("Jaden", false), /^By joining, you agree to get emails from Jaden/);
  assert.equal(listenCopy({ artist: "J", seconds: 30, gift: "PDF", item: null }).reward, "PDF");
});
