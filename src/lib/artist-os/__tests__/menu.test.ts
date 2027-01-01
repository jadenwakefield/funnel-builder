// Artist OS's menu, its pages and the sign-out passes. No database needed.
import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { decodeJwt, SignJWT } from "jose";
import { openMenu, readMenu, sealMenu } from "../menu.ts";
import { makeTheirOutPass, passSecret, readOutPass, readPass } from "../pass.ts";
import { pageHere, PLACES, placeFor, wordFor } from "../places.ts";
import { EXTRAS, FUNNEL_ROWS, MAIN } from "../../../components/shell/nav.ts";

const secret = passSecret("m".repeat(40))!;
const other = passSecret("n".repeat(40))!;
const good = {
  home: "https://app.test",
  name: "Maya",
  seal: false,
  light: true,
  hidden: false,
  tz: "Australia/Perth",
  rows: [
    { l: "Dashboard", i: "home", h: "/home" },
    { l: "Funnels", i: "funnels", f: 1 },
    { l: "Brand", i: "identity", r: [{ l: "Your brand", i: "identity", h: "/identity" }] },
  ],
  foot: [{ l: "Community", i: "community", h: "https://c.test/join", x: 1 }, { l: "Settings", i: "settings", h: "/preferences" }],
  tabs: ["/home"],
  releases: [{ t: "Midnight", h: "/release/1", d: "2027-02-01" }],
};

test("the agreed menu comes through as it is", () => assert.deepEqual(readMenu(good), good));

test("nothing that isn't a menu is taken for one", () => {
  for (const bad of [null, undefined, "x", {}, [], { ...good, home: "http://app.test" }, { ...good, home: "https://app.test/x" }, { ...good, home: "javascript:alert(1)" }, { ...good, rows: [] }, { ...good, rows: [good.rows[0]] }]) assert.equal(readMenu(bad), null, JSON.stringify(bad));
});

test("a row can't lead anywhere but Artist OS, or an https page in a new tab", () => {
  const hrefs = ["//evil.test", "/\\evil.test", "https://evil.test", "javascript:alert(1)", "@evil.test", "/a b", "/x#y", ".evil.test", "/@evil.test:80"];
  const m = readMenu({ ...good, rows: [good.rows[1], ...hrefs.map((h) => ({ l: "x", i: "home", h }))], foot: [{ l: "x", i: "home", h: "javascript:alert(1)", x: 1 }, { l: "x", i: "home", h: "http://c.test", x: 1 }], tabs: hrefs, releases: hrefs.map((h) => ({ t: "x", h, d: null })) })!;
  assert.deepEqual([m.rows.length, m.foot.length, m.tabs.length, m.releases.length], [1, 0, 0, 0]);
});

test("the cookie can't be changed, or made with another secret or from a pass", async () => {
  const id = randomUUID();
  const cookie = await sealMenu(readMenu(good)!, id, secret);
  assert.deepEqual(await openMenu(cookie, secret), { menu: good, artistOsUserId: id });
  const [h, b, s] = cookie.split(".");
  const changed = Buffer.from(JSON.stringify({ ...decodeJwt(cookie), sub: randomUUID() })).toString("base64url");
  for (const bad of [undefined, "", "x", `${h}.${changed}.${s}`, `${h}.${b}.`]) assert.equal(await openMenu(bad, secret), null);
  assert.equal(await openMenu(cookie, other), null);
  assert.equal(await openMenu(cookie, null), null);
  assert.ok("problem" in (await readPass(cookie, secret)));
  assert.equal(await readOutPass(cookie, secret), null);
  assert.ok(cookie.length < 3800);
});

test("every row under Funnels is a page here, and every page is in it once (Side Stage has its own row)", () => {
  assert.deepEqual([...FUNNEL_ROWS.map((i) => i.href), "/side-stage"].sort(), [...MAIN, ...EXTRAS].map((i) => i.href).sort());
  for (const r of FUNNEL_ROWS) assert.ok(Object.values(PLACES).includes(r.href), r.href);
});

test("only Artist OS's rows for pages here open here", () => {
  assert.equal(pageHere("/funnels?to=side-stage"), "/side-stage");
  for (const odd of [undefined, "/fans", "/funnels", "/funnels?to=constructor", "/funnels?to=side-stage&x=1", "https://x.test/funnels?to=fans"]) assert.equal(pageHere(odd), null, odd);
  const m = readMenu({ ...good, rows: [good.rows[1], { l: "Side Stage", i: "stage", h: "/funnels?to=side-stage" }] })!;
  assert.equal(m.rows.length, 2);
});

test("only a word from the list opens a page, and there's always a way back", () => {
  for (const odd of ["", "https://evil.test", "/fans", "constructor", "__proto__", "toString"]) assert.equal(placeFor(odd), "/");
  assert.equal(placeFor("upload"), "/fans/upload");
  assert.equal(wordFor("/analytics"), "stats");
  assert.equal(wordFor("/edit/123"), "pages");
});

const outPass = (o: { aud?: string; iss?: string; home?: unknown; age?: number; key?: Uint8Array } = {}) => {
  const iat = Math.floor(Date.now() / 1000) - (o.age ?? 0);
  return new SignJWT({ home: o.home ?? "https://app.test" }).setProtectedHeader({ alg: "HS256" }).setIssuer(o.iss ?? "artist-os").setAudience(o.aud ?? "funnel-builder-out").setSubject("11111111-1111-4111-8111-111111111111").setJti(randomUUID()).setIssuedAt(iat).setExpirationTime(iat + 60).sign(o.key ?? secret);
};

test("signing out takes a sign-out pass from Artist OS, and only goes back there", async () => {
  assert.deepEqual(await readOutPass(await outPass(), secret), { artistOsUserId: "11111111-1111-4111-8111-111111111111", home: "https://app.test" });
  for (const bad of [{ aud: "funnel-builder" }, { iss: "funnel-builder" }, { home: "https://app.test/evil" }, { home: "javascript:alert(1)" }, { home: 1 }, { age: 120 }, { key: other }]) assert.equal(await readOutPass(await outPass(bad), secret), null, JSON.stringify(bad));
  const theirs = await makeTheirOutPass("11111111-1111-4111-8111-111111111111", secret);
  const c = decodeJwt(theirs);
  assert.deepEqual([c.iss, c.aud, c.sub, c.exp! - c.iat!], ["funnel-builder", "artist-os-out", "11111111-1111-4111-8111-111111111111", 60]);
  assert.equal(await readOutPass(theirs, secret), null);
});
