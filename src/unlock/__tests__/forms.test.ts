import { test } from "node:test";
import assert from "node:assert/strict";
import { readOffer, readPage } from "../forms.ts";
import type { OfferKind } from "../flow.ts";

const from = (o: Record<string, string>) => (k: string) => o[k] ?? "";
const S = "http://127.0.0.1:54321";
const kinds = new Map<string, OfferKind>([
  ["pdf", "digital"],
  ["pack", "digital"],
  ["shirt", "physical"],
  ["call", "service"],
]);
const base = { song_title: "Song", artist_name: "Jaden", slug: "song" };
const page = (o: Record<string, string>, bumps: string[] = []) => readPage(from({ ...base, ...o }), bumps, kinds, S);

test("a page needs only a title, name and address: no offers", () => {
  const r = page({});
  assert.ok(r.ok);
  assert.deepEqual([r.value.free_offer_id, r.value.gift_offer_id, r.value.upsell_offer_id, r.value.bump_offer_ids], [null, null, null, []]);
  assert.equal(r.value.listen_seconds, 30);
});

test('"nothing yet" drops picks left in hidden boxes', () => {
  const r = page({ free_mode: "none", free_digital_id: "pdf", gift_offer_id: "pdf" });
  assert.ok(r.ok);
  assert.equal(r.value.free_offer_id, null);
  assert.equal(r.value.gift_offer_id, null);
});

test("the free offer must be the kind chosen, and the artist's own", () => {
  assert.equal(page({ free_mode: "digital", free_digital_id: "pdf" }).ok, true);
  assert.equal(page({ free_mode: "digital", free_digital_id: "shirt" }).ok, false);
  assert.equal(page({ free_mode: "digital", free_digital_id: "someone-elses" }).ok, false);
  assert.equal(page({ free_mode: "digital" }).ok, false);
  assert.equal(page({ free_mode: "physical", free_physical_id: "shirt", gift_offer_id: "call" }).ok, false);
});

test("an offer can't be in two places on one page", () => {
  assert.equal(page({ free_mode: "digital", free_digital_id: "pdf" }, ["pdf"]).ok, false);
  assert.equal(page({ upsell_offer_id: "pack" }, ["pack"]).ok, false);
  assert.equal(page({ upsell_offer_id: "shirt" }).ok, false);
  assert.equal(page({ upsell_offer_id: "call" }, ["pack"]).ok, true);
  assert.equal(page({}, ["nope"]).ok, false);
});

test("addresses, snippets, seconds and pixel ids are checked", () => {
  for (const slug of ["a", "My Song", "-x", "api", "claim", "a--b"]) assert.equal(page({ slug }).ok, false, slug);
  assert.equal(page({ audio_url: "http://x.test/a.mp3" }).ok, false);
  assert.equal(page({ audio_url: "https://x.test/a.mp3" }).ok, true);
  assert.equal(page({ audio_url: `${S}/storage/v1/object/public/media/u/a.mp3` }).ok, true);
  assert.equal(page({ listen_seconds: "4" }).ok, false);
  assert.equal(page({ pixel_id: "12ab" }).ok, false);
});

test("each kind of offer needs its own way to deliver", () => {
  const o = (x: Record<string, string>) => readOffer(from({ name: "X", ...x }), S);
  assert.equal(o({ kind: "digital" }).ok, false);
  assert.equal(o({ kind: "digital", download_url: "javascript:alert(1)" }).ok, false);
  assert.equal(o({ kind: "digital", download_url: "https://x.test/f" }).ok, true);
  assert.equal(o({ kind: "service" }).ok, false);
  assert.equal(o({ kind: "physical" }).ok, true);
  const phys = o({ kind: "physical", handling: "2.50", download_url: "https://left.over/f" });
  assert.ok(phys.ok);
  assert.deepEqual([phys.value.handling_cents, phys.value.download_url], [250, null]);
});

test("prices are read exactly or refused", () => {
  const o = (price: string) => readOffer(from({ name: "X", kind: "physical", price }), S);
  const r = o("9.50");
  assert.ok(r.ok);
  assert.equal(r.value.price_cents, 950);
  for (const bad of ["$9", "0.10", "9,50", "20000"]) assert.equal(o(bad).ok, false, bad);
});
