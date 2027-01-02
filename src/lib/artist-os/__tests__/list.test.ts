// The Sign-ups tab in Artist OS, against the LOCAL Supabase: who's on the list,
// searching it, and that one artist can never read another's.
// Run: npm run test:artist-os (with the app on :3100 too, it checks the address itself)
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import { SignJWT } from "jose";
import { LIST_PAGE, pageFor, searchFor, signUps } from "../list.ts";
import { passSecret, readFansPass, readListPass, readPass } from "../pass.ts";

const DB = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";
if (!/^http:\/\/(127\.0\.0\.1|localhost)[:/]/.test(DB)) throw new Error("Refusing to run against a database that isn't on this computer.");
const admin = createClient(DB, process.env.SUPABASE_SERVICE_ROLE_KEY ?? "", { auth: { persistSession: false, autoRefreshToken: false } });
const secret = passSecret(process.env.ARTIST_OS_SIGN_IN_SECRET)!;
const APP = "http://localhost:3100";
const run = Date.now().toString(36);
const ana = { id: "", os: randomUUID() };
const ben = { id: "", os: randomUUID() };
const ago = (days: number) => new Date(Date.now() - days * 86_400_000).toISOString();
const list = async (a: typeof ana, q = "", page = 0) => {
  const r = await signUps(admin, a.os, searchFor(q), page);
  assert.ok(r.linked);
  return r;
};
const pass = (f: { sub?: string; aud?: string; age?: number; key?: Uint8Array } = {}) => {
  const iat = Math.floor(Date.now() / 1000) - (f.age ?? 0);
  return new SignJWT({}).setProtectedHeader({ alg: "HS256" }).setIssuer("artist-os").setAudience(f.aud ?? "funnel-builder-list").setSubject(f.sub ?? ana.os).setJti(randomUUID()).setIssuedAt(iat).setExpirationTime(iat + 60).sign(f.key ?? secret);
};

before(async () => {
  for (const [a, tag] of [[ana, "ana"], [ben, "ben"]] as const) {
    const made = await admin.auth.admin.createUser({ email: `aosl-${tag}-${run}@funnel.test`, email_confirm: true });
    a.id = made.data.user!.id;
    assert.equal((await admin.from("artist_os_links").insert({ user_id: a.id, artist_os_user_id: a.os })).error, null);
  }
  const f = await admin.from("funnels").insert({ artist_id: ana.id, name: "Night Drive", slug: `aosl-${run}` }).select("id").single();
  assert.equal(f.error, null);
  const at = ago(3);
  const row = (artist: string, who: string, more: object) => ({ artist_id: artist, email: `${who}-${run}@fan.test`, name: who, city: null, source: "funnel", funnel_id: null, consent_text: "x", opted_in_at: ago(1), created_at: ago(1), unsubscribed_at: null, email_status: "ok", ...more });
  const put = await admin.from("fan_contacts").insert([
    row(ana.id, "Zoë", { email: `zoe-${run}@fan.test`, city: "Perth", funnel_id: f.data!.id, opted_in_at: ago(0) }),
    row(ana.id, "noname", { name: null, country: "NZ" }),
    row(ana.id, "listed", { city: "germany", source: "import", opted_in_at: at, created_at: at }),
    row(ana.id, "gone", { unsubscribed_at: ago(0) }),
    row(ana.id, "dead", { email_status: "bounced" }),
    row(ben.id, "bens", { city: "Perth" }),
  ]);
  assert.equal(put.error, null);
});
after(async () => {
  for (const a of [ana, ben]) if (a.id) await admin.auth.admin.deleteUser(a.id);
});

test("newest first, only people who can be reached, and an email only where there's no name", async () => {
  const r = await list(ana);
  assert.equal(r.total, 3);
  assert.deepEqual(r.fans.map((f) => [f.name, f.email, f.city, f.country, f.from, f.brought]), [
    ["Zoë", null, "Perth", "Australia", "Night Drive", false],
    [null, `noname-${run}@fan.test`, null, "New Zealand", null, false],
    ["listed", null, null, "Germany", "Added by you", true],
  ]);
  assert.deepEqual((await list(ben)).fans.map((f) => f.name), ["bens"]);
  assert.deepEqual(await signUps(admin, randomUUID(), "", 0), { linked: false });
});

test("searching: a name, a town, a country or an email, and nothing typed can widen it", async () => {
  const found = async (q: string) => (await list(ana, q)).fans.map((f) => f.name ?? "-");
  assert.deepEqual(await found("zoë"), ["Zoë"]);
  assert.deepEqual(await found("PERTH"), ["Zoë"]);
  assert.deepEqual(await found("new zea"), ["-"]);
  assert.deepEqual(await found(`noname-${run}@`), ["-"]);
  assert.deepEqual(await found("nobody at all"), []);
  for (const q of ['x%",artist_id.neq."', "x),artist_id.not.is.null,(name.eq.x", '\\",name.ilike."%', "x*,city.eq.Perth"]) assert.deepEqual(await found(q), [], q);
  assert.equal(searchFor("%%%"), "");
  assert.equal(searchFor("O'Neil-Smith, Jr."), "O'Neil-Smith Jr.");
  assert.equal(searchFor(["x"]), "");
  assert.deepEqual([pageFor(2), pageFor(-1), pageFor(1.5), pageFor("1"), pageFor(1e9)], [2, 0, 0, 0, 0]);
});

test("a long list comes a page at a time, with nobody missed or twice", async () => {
  const many = Array.from({ length: LIST_PAGE + 5 }, (_, i) => ({ artist_id: ben.id, email: `many-${i}-${run}@fan.test`, source: "funnel", consent_text: "x", opted_in_at: ago(5), created_at: ago(5) }));
  assert.equal((await admin.from("fan_contacts").insert(many)).error, null);
  const [one, two, past] = [await list(ben), await list(ben, "", 1), await list(ben, "", 9)];
  assert.deepEqual([one.total, one.fans.length, two.fans.length, past.fans.length], [LIST_PAGE + 6, LIST_PAGE, 6, 0]);
  assert.equal(new Set([...one.fans, ...two.fans].map((f) => f.id)).size, LIST_PAGE + 6);
});

test("the pass: reading names is its own kind", async () => {
  assert.equal(await readListPass(await pass(), secret), ana.os);
  for (const t of [await pass({ aud: "funnel-builder-fans" }), await pass({ aud: "funnel-builder" }), await pass({ age: 120 }), await pass({ key: passSecret("x".repeat(40))! })]) assert.equal(await readListPass(t, secret), null);
  assert.equal(await readFansPass(await pass(), secret), null);
  assert.deepEqual(await readPass(await pass(), secret), { problem: "bad" });
});

test("the address itself", async (t) => {
  if (!(await fetch(`${APP}/login`).then((r) => r.ok, () => false))) return t.skip("the app isn't running on :3100");
  const post = (token: string | null, body: unknown = {}) => fetch(`${APP}/api/artist-os/sign-ups`, { method: "POST", redirect: "manual", headers: token ? { authorization: `Bearer ${token}` } : {}, body: JSON.stringify(body) });
  const good = await post(await pass());
  assert.equal(good.status, 200);
  assert.equal(good.headers.get("cache-control"), "no-store");
  const text = await good.text();
  assert.equal(JSON.parse(text).total, 3);
  // Asking for someone else in the body changes nothing: the pass says who.
  assert.equal(await (await post(await pass(), { sub: ben.os, artist_id: ben.id })).text(), text);
  for (const bad of [null, "nonsense", await pass({ aud: "funnel-builder-fans" }), await pass({ age: 120 })]) {
    const r = await post(bad);
    assert.deepEqual([r.status, await r.text()], [401, '{"error":"refused"}']);
  }
});
