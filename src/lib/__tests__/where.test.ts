// Where fans are, which countries light up, and how an email's readers are said. No database needed.
import { test } from "node:test";
import assert from "node:assert/strict";
import { EVERYONE, sayTo, type Reader } from "../mail/to.ts";
import { glow, landsOf, SHAPES } from "../room/lands.ts";
import { countryOfFan, placesOf } from "../where.ts";

test("a fan's country is what they said, then their mobile, then their town", () => {
  assert.equal(countryOfFan({ country: "NZ", phone: "+61412345678", city: "London" }), "NZ");
  assert.equal(countryOfFan({ phone: "+61412345678", city: "London" }), "AU");
  assert.equal(countryOfFan({ city: "Melbourne" }), "AU");
  assert.equal(countryOfFan({ city: "Japan" }), "JP");
  assert.equal(countryOfFan({ city: "Somewhere, Brazil" }), "BR");
});
test("and never a guess", () => {
  for (const f of [{}, { country: "ZZ" }, { city: "the moon" }, { phone: "0412345678" }, { country: "", city: "", phone: "" }]) assert.equal(countryOfFan(f), null);
});
test("the list is counted by country and town, without the people who left", () => {
  const f = (code: string | null, city: string | null = null, unsubscribedAt: string | null = null) => ({ code, city, unsubscribedAt });
  assert.deepEqual(placesOf([f("AU", "Perth"), f("AU"), f("NZ"), f(null), f("AU", "Perth", "2027-01-01")]), { lands: { AU: 2, NZ: 1 }, towns: { "au-perth": 1 }, unknown: 1 });
});
test("towns light their country, and only real ones", () => {
  assert.deepEqual(landsOf({ "au-perth": 2, "au-sydney": 1, "au-nowhere": 5, "gb-london": 0 }), { AU: 3 });
  for (const c of ["AU", "NZ", "GB", "US", "JP", "BR", "ZA"]) assert.ok(SHAPES[c]?.length, c);
});
test("more fans is brighter, one is easy to see, none is dark", () => {
  assert.equal(glow(0, 10), 0);
  assert.equal(glow(10, 10), 1);
  assert.ok(glow(1, 10_000) >= 0.38);
  assert.ok(glow(5, 10) < glow(6, 10));
});
test("who an email goes to, in words", () => {
  const r = (id: string, name: string | null, code: string | null, country: string | null): Reader => ({ id, name, email: `${id}@fan.test`, code, country, city: "" });
  const all = [r("a", "Ana", "AU", "Australia"), r("b", null, "NZ", "New Zealand")];
  assert.equal(sayTo(EVERYONE, all, 2), "all 2 fans");
  assert.equal(sayTo({ ...EVERYONE, fans: ["a"] }, all, 1), "Ana");
  assert.equal(sayTo({ ...EVERYONE, fans: ["b"] }, all, 1), "b");
  assert.equal(sayTo({ ...EVERYONE, fans: ["a", "b"] }, all, 2), "2 fans");
  assert.equal(sayTo({ ...EVERYONE, countries: ["AU"] }, all, 1), "1 fan in Australia");
  assert.equal(sayTo({ ...EVERYONE, city: "byron bay" }, all, 3), "3 fans in Byron Bay");
});
