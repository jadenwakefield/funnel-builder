import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import test from "node:test";
import { toCsv } from "../csv.ts";
import { countryFrom } from "../geo.ts";
import { common, countries, countryOf, flag, readMobile, search } from "../phone.ts";

const read = (typed: string, country: string) => {
  const m = readMobile(typed, country);
  return m ? `${m.phone} ${m.country}` : m;
};

test("a local number gets its country's code", () => {
  for (const [typed, country, want] of [
    ["0400 123 456", "AU", "+61400123456 AU"],
    ["400123456", "AU", "+61400123456 AU"],
    ["(415) 555-2671", "US", "+14155552671 US"],
    ["1 415 555 2671", "US", "+14155552671 US"],
    ["55 1234 5678", "MX", "+525512345678 MX"],
    ["044 55 1234 5678", "MX", "+525512345678 MX"],
    ["1 55 1234 5678", "MX", "+525512345678 MX"],
    ["081 234 5678", "TH", "+66812345678 TH"],
  ]) assert.equal(read(typed, country), want, typed);
});

test("a number with its own code keeps it, whatever the drop-down says", () => {
  for (const [typed, country, want] of [
    ["+61 400 123 456", "AU", "+61400123456 AU"],
    ["+61 400 123 456", "", "+61400123456 AU"],
    ["+66 81 234 5678", "AU", "+66812345678 TH"],
    ["0066 81 234 5678", "AU", "+66812345678 TH"],
    ["+52 1 55 1234 5678", "US", "+525512345678 MX"],
    ["+1 (415) 555‑2671", "AU", "+14155552671 US"],
    ["61400123456", "AU", "+61400123456 AU"],
  ]) assert.equal(read(typed, country), want, typed);
});

test("countries that share a code keep the one they picked", () => {
  assert.equal(read("7911 123456", "GB"), "+447911123456 GB");
  assert.equal(read("613 555 1234", "CA"), "+16135551234 CA");
});

test("empty is fine, and wrong numbers aren't", () => {
  assert.equal(readMobile("  ", "AU"), "");
  assert.equal(readMobile("", ""), "");
  for (const [typed, country] of [["0400 123 456", "US"], ["0400 123 45", "AU"], ["02 9374 4000", "AU"], ["0400 123 456", ""], ["0400 123 456", "ZZ"], ["call me", "AU"], ["+", "AU"], ["081 234 5678", "AU"]]) assert.equal(readMobile(typed, country), null, `${typed} ${country}`);
});

test("the drop-down follows a number typed with a +", () => {
  assert.equal(countryOf("+66 8", "AU"), "TH");
  assert.equal(countryOf("0400", "AU"), null);
  assert.equal(countryOf("+", "AU"), null);
  assert.equal(countryOf("+1 415", "CA"), "CA");
  assert.equal(countryOf("+1", "AU"), "US");
});

test("countries can be found by name, nickname, letters or code", () => {
  const all = countries();
  assert.ok(all.length > 200);
  for (const [q, id] of [["austral", "AU"], ["usa", "US"], ["uk", "GB"], ["mex", "MX"], ["thai", "TH"], ["+66", "TH"], ["61", "AU"], ["cote", "CI"], ["turkey", "TR"], ["au", "AU"]]) assert.ok(search(all, q).slice(0, 3).some((c) => c.id === id), `${q}: ${search(all, q).slice(0, 3).map((c) => c.id)}`);
  assert.deepEqual(search(all, "zzzz"), []);
});

test("the first guess comes from the connection, and nonsense is ignored", () => {
  const geo = Buffer.from(JSON.stringify({ country: { code: "TH" } })).toString("base64");
  assert.equal(countryFrom(new Headers({ "x-nf-geo": geo })), "TH");
  assert.equal(countryFrom(new Headers({ "x-country": "au" })), "AU");
  assert.equal(countryFrom(new Headers({ "x-nf-geo": "!!" })), "");
  assert.equal(countryFrom(new Headers()), "");
});

test("the download keeps + numbers clean, and still blocks formulas", () => {
  assert.equal(toCsv([["+61400123456", "+1+1", "=A1"]]), '\uFEFF"+61400123456","\'+1+1","\'=A1"');
});

test("the list starts with the fan's own country, never twice", () => {
  const ids = (now: string) => common(countries(), now).map((c) => c.id);
  assert.deepEqual(ids("TH"), ["TH", "US", "AU", "GB", "CA"]);
  assert.deepEqual(ids("AU"), ["AU", "US", "GB", "CA"]);
  assert.deepEqual(ids(""), ["US", "AU", "GB", "CA"]);
});

test("every country in the list has a flag picture", () => {
  const missing = countries().filter((c) => !existsSync(`public${flag(c.id)}`));
  assert.deepEqual(missing.map((c) => c.id), []);
});
