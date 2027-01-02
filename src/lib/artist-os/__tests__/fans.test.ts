// Fan counts for Artist OS, against the LOCAL Supabase: joining, joining again,
// leaving, a dead address, an upload, Kit and a removal. And the pass: one
// artist can never read another's, and neither kind of pass does the other's job.
// Run: npm run test:artist-os (with the app on :3100 too, it checks the address itself)
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import { SignJWT } from "jose";
import { dayIn, fanCounts } from "../fans.ts";
import { passSecret, readFansPass, readPass } from "../pass.ts";

const DB = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";
if (!/^http:\/\/(127\.0\.0\.1|localhost)[:/]/.test(DB)) throw new Error("Refusing to run against a database that isn't on this computer.");
const admin = createClient(DB, process.env.SUPABASE_SERVICE_ROLE_KEY ?? "", { auth: { persistSession: false, autoRefreshToken: false } });
const secret = passSecret(process.env.ARTIST_OS_SIGN_IN_SECRET)!;
const APP = "http://localhost:3100";

const SYDNEY = dayIn("Australia/Sydney")!;
const run = Date.now().toString(36);
const ana = { id: "", os: randomUUID(), funnel: "" };
const ben = { id: "", os: randomUUID(), funnel: "" };
const STEP = randomUUID();
const email = (who: string) => `${who}-${run}@fan.test`;

const ok = <T extends { error: { message: string } | null }>(r: T) => {
  assert.equal(r.error, null, r.error?.message);
  return r;
};
const join = (a: typeof ana, who: string) =>
  admin.rpc("fan_join", { p_funnel_id: a.funnel, p_step_id: STEP, p_form_id: "form1", p_email: email(who), p_name: who, p_phone: "", p_city: "", p_consent: "Yes", p_ip_hash: null, p_replaces: null }).then(ok);
const at = (who: string, change: object) => admin.from("fan_contacts").update(change).eq("email", email(who)).then(ok);
const ask = (a: typeof ana) => fanCounts(admin, a.os, SYDNEY);
const ago = (days: number) => new Date(Date.now() - days * 86_400_000).toISOString();

const pass = (f: { sub?: string; aud?: string; age?: number; life?: number; key?: Uint8Array; email?: string } = {}) => {
  const iat = Math.floor(Date.now() / 1000) - (f.age ?? 0);
  return new SignJWT(f.email ? { email: f.email, email_verified: true } : {})
    .setProtectedHeader({ alg: "HS256" })
    .setIssuer("artist-os")
    .setAudience(f.aud ?? "funnel-builder-fans")
    .setSubject(f.sub ?? ana.os)
    .setJti(randomUUID())
    .setIssuedAt(iat)
    .setExpirationTime(iat + (f.life ?? 60))
    .sign(f.key ?? secret);
};

before(async () => {
  for (const [a, tag] of [[ana, "ana"], [ben, "ben"]] as const) {
    const made = await admin.auth.admin.createUser({ email: `aosf-${tag}-${run}@funnel.test`, email_confirm: true });
    a.id = made.data.user!.id;
    ok(await admin.from("artist_os_links").insert({ user_id: a.id, artist_os_user_id: a.os }));
    const doc = { steps: [{ id: STEP, blocks: [{ id: "form1", type: "form", props: {} }] }] };
    a.funnel = ok(await admin.from("funnels").insert({ artist_id: a.id, name: tag, slug: `aosf-${tag}-${run}`, published: doc, status: "published" }).select("id").single()).data!.id;
  }
});
after(async () => {
  for (const a of [ana, ben]) if (a.id) await admin.auth.admin.deleteUser(a.id);
});

test("an artist who has never opened Funnels isn't linked, which isn't the same as no fans", async () => {
  assert.deepEqual(await fanCounts(admin, randomUUID(), SYDNEY), { linked: false });
  assert.deepEqual(await ask(ana), { linked: true, reachable: 0, joined: {} });
});

test("join, join again, leave, dead address, come back, upload, Kit, remove", async () => {
  const today = SYDNEY(new Date().toISOString());
  await join(ana, "amy");
  await join(ana, "bob");
  await join(ana, "amy");
  assert.deepEqual(await ask(ana), { linked: true, reachable: 2, joined: { [today]: 2 } });

  await at("amy", { unsubscribed_at: new Date().toISOString() });
  await at("bob", { email_status: "bounced" });
  assert.deepEqual(await ask(ana), { linked: true, reachable: 0, joined: {} });
  await join(ana, "amy");
  assert.deepEqual(await ask(ana), { linked: true, reachable: 1, joined: { [today]: 1 } });

  // An old list, and two people from Kit: one with the day they joined, one without.
  const moment = new Date().toISOString();
  const row = (who: string, source: string, opted: string) => ({ artist_id: ana.id, email: email(who), source, consent_text: "x", opted_in_at: opted, created_at: moment });
  ok(await admin.from("fan_contacts").insert([row("up1", "import", moment), row("up2", "import", moment), row("kit-dated", "kit", ago(10)), row("kit-undated", "kit", moment)]));
  const withLists = { linked: true, reachable: 5, joined: { [today]: 1, [SYDNEY(ago(10))]: 1 } };
  assert.deepEqual(await ask(ana), withLists);
  await join(ana, "up1"); // already reachable, so they aren't someone new
  assert.deepEqual(await ask(ana), withLists);

  ok(await admin.from("fan_contacts").delete().eq("email", email("amy")));
  assert.deepEqual(await ask(ana), { linked: true, reachable: 4, joined: { [SYDNEY(ago(10))]: 1 } });
  assert.deepEqual(await ask(ben), { linked: true, reachable: 0, joined: {} });
});

test("more than 1,000 joins are all counted", async () => {
  const rows = Array.from({ length: 2300 }, (_, i) => ({ artist_id: ben.id, email: `n${i}-${run}@fan.test`, source: "funnel", consent_text: "x", opted_in_at: ago(5) }));
  ok(await admin.from("fan_contacts").insert(rows));
  assert.deepEqual(await ask(ben), { linked: true, reachable: 2300, joined: { [SYDNEY(ago(5))]: 2300 } });
});

test("a day is the artist's own day", () => {
  assert.equal(dayIn("Australia/Sydney")!("2026-12-31T14:00:00Z"), "2027-01-01");
  assert.equal(dayIn("America/New_York")!("2026-12-31T14:00:00Z"), "2026-12-31");
  assert.equal(dayIn("Not/AZone"), null);
});

test("a failed read is an error, never a zero", async () => {
  const shut = createClient(DB, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? "", { auth: { persistSession: false } });
  await assert.rejects(fanCounts(shut, ana.os, SYDNEY), /^Error: link 42501$/);
});

test("the pass: only a fresh one, made for this, by Artist OS", async () => {
  assert.equal(await readFansPass(await pass(), secret), ana.os);
  const bad = [pass({ aud: "funnel-builder" }), pass({ age: 120 }), pass({ life: 3600 }), pass({ sub: "me" }), pass({ key: passSecret("x".repeat(40))! })];
  for (const t of await Promise.all(bad)) assert.equal(await readFansPass(t, secret), null);
  assert.deepEqual(await readPass(await pass({ email: "ana@funnel.test" }), secret), { problem: "bad" }); // can't sign anyone in
});

test("the address itself", async (t) => {
  if (!(await fetch(`${APP}/login`).then((r) => r.ok, () => false))) return t.skip("the app isn't running on :3100");
  const post = async (token: string | null, body: unknown = { tz: "Australia/Sydney" }) => {
    const r = await fetch(`${APP}/api/artist-os/fans`, { method: "POST", redirect: "manual", headers: token ? { authorization: `Bearer ${token}` } : {}, body: JSON.stringify(body) });
    return { status: r.status, text: await r.text(), cache: r.headers.get("cache-control") };
  };
  const good = await post(await pass());
  assert.equal(good.status, 200);
  assert.equal(good.cache, "no-store");
  assert.deepEqual(Object.keys(JSON.parse(good.text)).sort(), ["joined", "linked", "reachable"]);
  assert.ok(!good.text.includes("@"));
  // Asking for someone else in the body changes nothing: the pass says who.
  assert.equal((await post(await pass(), { tz: "Australia/Sydney", sub: ben.os, artist: ben.id })).text, good.text);
  for (const t of [null, "nonsense", await pass({ aud: "funnel-builder", email: "ana@funnel.test" }), await pass({ age: 120 }), await pass({ key: passSecret("x".repeat(40))! })]) {
    const r = await post(t);
    assert.equal(r.status, 401);
    assert.equal(r.text, '{"error":"refused"}');
  }
  assert.equal((await post(await pass(), { tz: "nowhere" })).status, 400);
  assert.notEqual((await fetch(`${APP}/api/artist-os/fans`, { redirect: "manual" })).status, 200);
});
