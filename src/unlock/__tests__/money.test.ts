// Run: npm run test:unlock (Node's own test runner, types stripped natively).
import { test } from "node:test";
import assert from "node:assert/strict";
import { dollarsToCents, rateToCents, orderTotal, formatMoney, otoChargeable } from "../money.ts";

test("dollarsToCents reads plain dollar prices", () => {
  assert.equal(dollarsToCents("9"), 900);
  assert.equal(dollarsToCents("9.5"), 950);
  assert.equal(dollarsToCents("9.50"), 950);
  assert.equal(dollarsToCents(" 27.99 "), 2799);
  assert.equal(dollarsToCents("0"), 0);
});

test("dollarsToCents refuses anything that isn't a price", () => {
  for (const bad of ["", "abc", "-1", "9.999", "1e3", "$9", "9,50", "NaN"]) assert.equal(dollarsToCents(bad), null, bad);
});

test("rateToCents rounds Printful's string rates without float drift", () => {
  assert.equal(rateToCents("13.60"), 1360);
  assert.equal(rateToCents("4.99"), 499);
  assert.equal(rateToCents("0.29"), 29); // 0.29 * 100 = 28.999999999999996
  assert.equal(rateToCents("x"), null);
  assert.equal(rateToCents("-2.00"), null);
});

test("orderTotal is shipping + handling, plus the bump only when ticked", () => {
  assert.equal(orderTotal({ shippingCents: 799, handlingCents: 0, bump: false, bumpCents: 900 }), 799);
  assert.equal(orderTotal({ shippingCents: 799, handlingCents: 100, bump: true, bumpCents: 900 }), 1799);
});

test("orderTotal refuses negative or fractional parts", () => {
  assert.throws(() => orderTotal({ shippingCents: -1, handlingCents: 0, bump: false, bumpCents: 0 }));
  assert.throws(() => orderTotal({ shippingCents: 1.5, handlingCents: 0, bump: false, bumpCents: 0 }));
});

test("formatMoney shows US dollars plainly", () => {
  assert.equal(formatMoney(799), "US$7.99");
  assert.equal(formatMoney(1000), "US$10.00");
});

test("the upsell is only charged once, and only after the tripwire is paid", () => {
  assert.equal(otoChargeable({ status: "paid", oto_status: null }), true);
  assert.equal(otoChargeable({ status: "paid", oto_status: "requires_action" }), true);
  assert.equal(otoChargeable({ status: "pending_payment", oto_status: null }), false);
  assert.equal(otoChargeable({ status: "paid", oto_status: "accepted" }), false);
  assert.equal(otoChargeable({ status: "paid", oto_status: "declined" }), false);
  assert.equal(otoChargeable({ status: "paid", oto_status: "failed" }), false);
});
