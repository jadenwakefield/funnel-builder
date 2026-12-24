import { test } from "node:test";
import assert from "node:assert/strict";
import { topCities } from "../cities.ts";
import { serviceOf } from "../services.ts";
import { showDay, today, upcoming } from "../shows.ts";

test("a pasted link gets the right service", () => {
  const names = (urls: string[]) => urls.map((u) => serviceOf(u)?.name ?? null);
  assert.deepEqual(
    names([
      "https://open.spotify.com/track/1",
      "https://music.youtube.com/watch?v=1",
      "https://www.youtube.com/@me",
      "https://youtu.be/1",
      "https://myband.bandcamp.com/album/x",
      "https://m.facebook.com/me",
      " https://www.instagram.com/me ",
      "https://shop.example.com/tee",
    ]),
    ["Spotify", "YouTube Music", "YouTube", "YouTube", "Bandcamp", "Facebook", "Instagram", "shop.example.com"],
  );
});

test("lookalike sites and things that aren't web links aren't mistaken for a service", () => {
  assert.equal(serviceOf("https://notspotify.com/x")?.name, "notspotify.com");
  assert.equal(serviceOf("https://spotify.com.evil.test/x")?.name, "spotify.com.evil.test");
  for (const bad of ["", "spotify.com/x", "javascript:alert(1)", "https://localhost/x", "data:text/html,x"]) assert.equal(serviceOf(bad), null, bad);
});

test("show days are read as written, whatever the time zone", () => {
  assert.deepEqual(showDay("2027-03-14"), { day: "14", month: "Mar", weekday: "Sunday", year: 2027 });
  for (const bad of ["", "14/03/2027", "2027-02-31", "2027-13-01"]) assert.equal(showDay(bad), null, bad);
});

test("shows: soonest first, today's stays, yesterday's goes, no date goes last", () => {
  const now = new Date(2027, 2, 14, 23, 30).getTime(); // late that night, local time
  assert.equal(today(now), "2027-03-14");
  const s = (date: string) => ({ date });
  const all = [s(""), s("2027-05-01"), s("2027-03-13"), s("2027-03-14")];
  assert.deepEqual(upcoming(all, now).map((x) => x.date), ["2027-03-14", "2027-05-01", ""]);
  assert.equal(upcoming(all, 0).length, 4); // before the clock is known
});

test("fans per city: spellings join up, unsubscribed fans don't count", () => {
  const fan = (city: string | null, unsubscribedAt: string | null = null) => ({ city, unsubscribedAt });
  const got = topCities([fan("sydney "), fan("Sydney, NSW"), fan("SYDNEY"), fan("Byron  bay"), fan("Perth"), fan("Perth"), fan("Hobart", "2026-01-01"), fan(""), fan(null)]);
  assert.deepEqual(got.map((c) => [c.name, c.fans]), [["Sydney", 3], ["Perth", 2], ["Byron Bay", 1]]);
});
