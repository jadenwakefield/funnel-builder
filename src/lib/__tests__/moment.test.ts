import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { momentOf, toInput, withOffset } from "../moment.ts";

// Run a little code as if on a computer in another time zone.
const inZone = (tz: string, code: string) =>
  execFileSync(process.execPath, ["--input-type=module", "-e", `import * as m from ${JSON.stringify(new URL("../moment.ts", import.meta.url).href)}; console.log(${code})`], {
    env: { ...process.env, TZ: tz },
    encoding: "utf8",
    stdio: ["ignore", "pipe", "ignore"],
  }).trim();

test("the artist's offset is saved, daylight saving included", () => {
  assert.equal(inZone("Australia/Sydney", 'm.withOffset("2027-01-15T09:00")'), "2027-01-15T09:00+11:00");
  assert.equal(inZone("Australia/Sydney", 'm.withOffset("2027-07-15T09:00")'), "2027-07-15T09:00+10:00");
  assert.equal(inZone("America/New_York", 'm.withOffset("2027-01-15T09:00")'), "2027-01-15T09:00-05:00");
  assert.equal(inZone("Asia/Kolkata", 'm.withOffset("2027-01-15T09:00")'), "2027-01-15T09:00+05:30");
});

test("same moment: a London fan's countdown ends when Sydney's does", () => {
  const saved = "2027-01-15T09:00+11:00";
  assert.equal(inZone("Europe/London", `new Date(m.momentOf("${saved}", "same")).toISOString()`), "2027-01-14T22:00:00.000Z");
});

test("fan's clock: midnight is midnight wherever they are", () => {
  const saved = "2027-01-15T00:00+11:00";
  assert.equal(inZone("Europe/London", `new Date(m.momentOf("${saved}", "fan")).toISOString()`), "2027-01-15T00:00:00.000Z");
  assert.equal(inZone("America/New_York", `new Date(m.momentOf("${saved}", "fan")).toISOString()`), "2027-01-15T05:00:00.000Z");
});

test("the box shows what was picked, older dates still work, and nonsense is refused", () => {
  assert.equal(toInput("2027-01-15T09:00+11:00"), "2027-01-15T09:00");
  assert.equal(momentOf("2027-01-15T09:00", "same"), new Date(2027, 0, 15, 9).getTime());
  assert.equal(momentOf("", "same"), null);
  assert.equal(momentOf("soon", "fan"), null);
  assert.equal(withOffset(""), "");
});
