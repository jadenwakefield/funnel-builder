// Side Stage's map and its towns. No database needed.
import { test } from "node:test";
import assert from "node:assert/strict";
import { CITIES, cityById, cityFrom, countryName, findCities } from "../room/cities.ts";
import { LAND } from "../room/land.ts";
import { across, dotAt, down, HEIGHT, spotAt, unpack, WIDTH } from "../room/projection.ts";

const dots = LAND.flatMap((r, row) => [...unpack(r)].flatMap((c, col) => (c === "1" ? [dotAt(col, row)] : [])));

test("the map is whole", () => {
  assert.equal(LAND.length, down);
  for (const r of LAND) assert.equal(unpack(r).length, across);
  assert.ok(dots.length > 3000);
});

test("every town is on the map, on or right beside land", () => {
  const off = CITIES.filter((c) => {
    const { x, y } = spotAt(c.lat, c.lon);
    assert.ok(x > 0 && x < WIDTH && y > 0 && y < HEIGHT, c.id);
    return Math.min(...dots.map((d) => Math.hypot(d.x - x, d.y - y))) > 1.1;
  });
  assert.deepEqual(off.map((c) => c.id), []);
});

test("no town is listed twice, and every country has a name", () => {
  assert.equal(new Set(CITIES.map((c) => c.id)).size, CITIES.length);
  for (const c of CITIES) assert.notEqual(countryName(c.country), c.country);
  assert.equal(cityById("au-perth")?.name, "Perth");
  for (const bad of ["", null, undefined, "au-nowhere", "__proto__"]) assert.equal(cityById(bad), null);
});

test("what fans type finds their town, or nothing: never a guess", () => {
  const at = (s: string, c?: string) => cityFrom(s, c)?.id ?? null;
  assert.equal(at("sydney "), "au-sydney");
  assert.equal(at("SYDNEY, NSW"), "au-sydney");
  assert.equal(at("Perth WA"), "au-perth");
  assert.equal(at("nyc"), "us-new-york");
  assert.equal(at("Bali"), "id-bali");
  assert.equal(at("São Paulo"), "br-sao-paulo");
  assert.equal(at("sao paulo"), "br-sao-paulo");
  assert.equal(at("Newcastle"), null); // two of them
  assert.equal(at("Newcastle", "AU"), "au-newcastle");
  assert.equal(at("Newcastle, UK"), "gb-newcastle");
  assert.equal(at("Newcastle NSW"), "au-newcastle");
  assert.equal(at("London"), null);
  assert.equal(at("London", "GB"), "gb-london");
  assert.equal(at("London, England"), "gb-london");
  assert.equal(at("Perth", "GB"), null); // Perth, Scotland isn't on the list
  assert.equal(at("Austin, TX"), "us-austin");
  assert.equal(at("Portland, ME"), null); // ours is in Oregon
  assert.equal(at("Birmingham, AL"), "us-birmingham");
  for (const s of ["", "  ", "my house", "x".repeat(500), "sydney street", "Paris, Texas"]) assert.equal(at(s), null, s);
});

test("the list narrows as they type", () => {
  assert.equal(findCities("per")[0].id, "au-perth");
  assert.equal(findCities("newc")[0].id, "au-newcastle");
  assert.deepEqual(findCities("p"), []);
  assert.ok(findCities("new", 4).length === 4);
  assert.ok(findCities("indonesia").every((c) => c.country === "ID"));
});
