// Sign in from Artist OS, end to end against the LOCAL Supabase: the same code
// the site runs, with an in-memory session in place of the browser's cookies.
// Run: npm run test:artist-os
import { after, test } from "node:test";
import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { SignJWT, UnsecuredJWT } from "jose";
import { enterFromArtistOs } from "../enter.ts";
import { passSecret } from "../pass.ts";

const DB = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";
const ANON = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? "";
const SERVICE = process.env.SUPABASE_SERVICE_ROLE_KEY ?? "";
if (!/^http:\/\/(127\.0\.0\.1|localhost)[:/]/.test(DB)) throw new Error("Refusing to run against a database that isn't on this computer.");

const opts = { auth: { persistSession: false, autoRefreshToken: false } };
const admin = createClient(DB, SERVICE, opts);
const browser = () => createClient(DB, ANON, opts); // one "browser", signed out
const secret = passSecret(randomBytes(32).toString("hex"))!;

const run = Date.now().toString(36);
let n = 0;
const newEmail = (tag: string) => `aos-${tag}-${run}-${n++}@funnel.test`;

type Fields = {
  sub?: string;
  email?: string;
  verified?: unknown;
  aud?: string;
  iss?: string;
  jti?: string;
  age?: number;
  life?: number;
  name?: string;
  key?: Uint8Array;
};
function makePass(f: Fields = {}) {
  const iat = Math.floor(Date.now() / 1000) - (f.age ?? 0);
  return new SignJWT({ email: f.email ?? newEmail("x"), email_verified: f.verified ?? true, name: f.name ?? "Test Artist" })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuer(f.iss ?? "artist-os")
    .setAudience(f.aud ?? "funnel-builder")
    .setSubject(f.sub ?? randomUUID())
    .setJti(f.jti ?? randomUUID())
    .setIssuedAt(iat)
    .setExpirationTime(iat + (f.life ?? 60))
    .sign(f.key ?? secret);
}

const logged: string[] = [];
const enter = (token: string, session: SupabaseClient = browser(), switchOk = false) =>
  enterFromArtistOs({ token, secret, admin, session, switchOk, log: (...a) => logged.push(a.join(" ")) });
const who = async (session: SupabaseClient) => (await session.auth.getUser()).data.user;
const stopped = (reason: string) => ({ status: "stop", reason });

async function makeAccount(email: string, confirmed = true, password?: string) {
  const { data, error } = await admin.auth.admin.createUser({ email, email_confirm: confirmed, password });
  if (error) throw error;
  return data.user.id;
}
async function usersWith(email: string) {
  const { data, error } = await admin.auth.admin.listUsers({ perPage: 1000 });
  if (error) throw error;
  return data.users.filter((u) => u.email === email);
}

// Only the accounts this run made (their address holds this run's id).
after(async () => {
  const { data } = await admin.auth.admin.listUsers({ perPage: 1000 });
  for (const u of data.users) if (u.email?.startsWith("aos-") && u.email.includes(`-${run}-`)) await admin.auth.admin.deleteUser(u.id);
});

test("a good pass makes the account, links it and signs in; the next pass opens the same one", async () => {
  const sub = randomUUID();
  const email = newEmail("new");
  const s = browser();
  assert.deepEqual(await enter(await makePass({ sub, email: email.toUpperCase(), name: "Night Bus" }), s), { status: "ok" });
  const user = await who(s);
  assert.equal(user?.email, email);
  const { data: profile } = await s.from("profiles").select("display_name").single();
  assert.equal(profile?.display_name, "Night Bus");

  const again = browser();
  assert.deepEqual(await enter(await makePass({ sub, email }), again), { status: "ok" });
  assert.equal((await who(again))?.id, user?.id);
});

test("an existing account links by confirmed email and keeps its funnel and fan", async () => {
  const email = newEmail("old");
  const id = await makeAccount(email);
  const f = await admin
    .from("funnels")
    .insert({ artist_id: id, name: "Live one", slug: `aos-${run}`, status: "published", published: { steps: [] } })
    .select()
    .single();
  assert.equal(f.error, null);
  const fan = await admin.from("fan_contacts").insert({ artist_id: id, email: newEmail("fan"), consent_text: "Yes" }).select().single();
  assert.equal(fan.error, null);

  const s = browser();
  assert.deepEqual(await enter(await makePass({ email }), s), { status: "ok" });
  assert.equal((await who(s))?.id, id);
  assert.deepEqual((await s.from("funnels").select()).data, [f.data]);
  assert.deepEqual((await admin.from("fan_contacts").select().eq("artist_id", id)).data, [fan.data]);
  assert.equal((await usersWith(email)).length, 1);
});

test("expired, too long-lived and future passes are refused", async () => {
  assert.deepEqual(await enter(await makePass({ age: 90 })), stopped("expired"));
  assert.deepEqual(await enter(await makePass({ age: 90, life: 3600 })), stopped("expired"));
  assert.deepEqual(await enter(await makePass({ life: 3600 })), stopped("bad"));
  assert.deepEqual(await enter(await makePass({ age: -120 })), stopped("bad"));
});

test("a used pass is refused", async () => {
  const token = await makePass();
  assert.deepEqual(await enter(token), { status: "ok" });
  const s = browser();
  assert.deepEqual(await enter(token, s), stopped("used"));
  assert.equal(await who(s), null);
});

test("two uses at once: only one gets in", async () => {
  const email = newEmail("race");
  await makeAccount(email);
  const token = await makePass({ email });
  const browsers = Array.from({ length: 5 }, browser);
  const results = await Promise.all(browsers.map((s) => enter(token, s)));
  assert.equal(results.filter((r) => r.status === "ok").length, 1);
  assert.equal(results.filter((r) => r.status === "stop" && r.reason === "used").length, 4);
  assert.equal((await Promise.all(browsers.map(who))).filter(Boolean).length, 1);
});

// Tapping "Funnels" twice on a first visit makes two passes for one artist.
// Repeated, as the slip (0011) only showed about once in 60 tries.
test("two passes at once for a new link: both get in, never a wrong 'clash'", async () => {
  const answers = await Promise.all(
    Array.from({ length: 12 }, async () => {
      const email = newEmail("tap");
      await makeAccount(email);
      const sub = randomUUID();
      const claim = () =>
        admin.rpc("claim_artist_os_pass", {
          p_pass_id: randomUUID(),
          p_expires_at: new Date(Date.now() + 60_000).toISOString(),
          p_artist_os_user_id: sub,
          p_email: email,
          p_email_confirmed: true,
          p_current_user_id: null,
          p_switch_ok: false,
        });
      return (await Promise.all(Array.from({ length: 5 }, claim))).map((r) => (r.data as { status: string } | null)?.status ?? r.error?.code);
    }),
  );
  assert.deepEqual([...new Set(answers.flat())], ["ok"]);
});

test("a changed pass, a wrong secret and an unsigned pass are refused", async () => {
  const [head, , sig] = (await makePass()).split(".");
  const [, otherBody] = (await makePass()).split(".");
  assert.deepEqual(await enter([head, otherBody, sig].join(".")), stopped("bad"));
  assert.deepEqual(await enter(await makePass({ key: new Uint8Array(randomBytes(32)) })), stopped("bad"));
  const now = Math.floor(Date.now() / 1000);
  const claims = { iss: "artist-os", aud: "funnel-builder", sub: randomUUID(), jti: randomUUID(), iat: now, exp: now + 60 };
  assert.deepEqual(await enter(new UnsecuredJWT({ ...claims, email: newEmail("x"), email_verified: true }).encode()), stopped("bad"));
  assert.deepEqual(await enter("not a pass"), stopped("bad"));
});

test("a pass for another app, or from one, is refused", async () => {
  assert.deepEqual(await enter(await makePass({ aud: "another-app" })), stopped("bad"));
  assert.deepEqual(await enter(await makePass({ iss: "another-app" })), stopped("bad"));
});

test("an unconfirmed email can't make or link an account", async () => {
  const fresh = newEmail("unconf");
  assert.deepEqual(await enter(await makePass({ email: fresh, verified: false })), stopped("unconfirmed"));
  assert.deepEqual(await enter(await makePass({ email: fresh, verified: "true" })), stopped("unconfirmed"));
  assert.equal((await usersWith(fresh)).length, 0);
  const taken = newEmail("unconf");
  const id = await makeAccount(taken);
  assert.deepEqual(await enter(await makePass({ email: taken, verified: false })), stopped("unconfirmed"));
  assert.equal((await admin.from("artist_os_links").select().eq("user_id", id)).data?.length, 0);
});

test("a changed email still opens the same account", async () => {
  const sub = randomUUID();
  const s1 = browser();
  assert.deepEqual(await enter(await makePass({ sub, email: newEmail("before") }), s1), { status: "ok" });
  const s2 = browser();
  const changed = newEmail("after");
  assert.deepEqual(await enter(await makePass({ sub, email: changed, verified: false }), s2), { status: "ok" });
  const [a, b] = [await who(s1), await who(s2)];
  assert.ok(a && b);
  assert.equal(b.id, a.id);
  assert.equal((await usersWith(changed)).length, 0);
});

test("an email clash stops and joins nothing", async () => {
  const sub = randomUUID();
  assert.deepEqual(await enter(await makePass({ sub, email: newEmail("mine") })), { status: "ok" });
  // My email changes to one that has its own builder account.
  const theirs = newEmail("theirs");
  const theirId = await makeAccount(theirs);
  const s = browser();
  assert.deepEqual(await enter(await makePass({ sub, email: theirs }), s), stopped("clash"));
  assert.equal(await who(s), null);
  assert.equal((await admin.from("artist_os_links").select().eq("user_id", theirId)).data?.length, 0);
  // A different Artist OS artist turns up with an email that's already linked.
  const linked = newEmail("linked");
  assert.deepEqual(await enter(await makePass({ email: linked })), { status: "ok" });
  assert.deepEqual(await enter(await makePass({ email: linked })), stopped("clash"));
});

test("someone else signed in: asks first, keeps the pass, then switches", async () => {
  const [first, second] = [newEmail("first"), newEmail("second")];
  const s = browser();
  assert.deepEqual(await enter(await makePass({ email: first }), s), { status: "ok" });
  const token = await makePass({ email: second });
  assert.deepEqual(await enter(token, s), { status: "switch", current: first, next: second });
  assert.equal((await who(s))?.email, first);
  assert.equal((await usersWith(second)).length, 0);
  assert.deepEqual(await enter(token, s, true), { status: "ok" });
  assert.equal((await who(s))?.email, second);
  assert.deepEqual(await enter(token, s, true), stopped("used"));
});

test("an unconfirmed builder account loses any password set on it", async () => {
  const email = newEmail("squat");
  const password = randomBytes(16).toString("hex");
  const id = await makeAccount(email, false, password);
  const s = browser();
  assert.deepEqual(await enter(await makePass({ email }), s), { status: "ok" });
  assert.equal((await who(s))?.id, id);
  assert.equal((await browser().auth.signInWithPassword({ email, password })).error?.code, "invalid_credentials");
});

test("with no secret, or a short one, the feature is off", async () => {
  assert.equal(passSecret(undefined), null);
  assert.equal(passSecret(""), null);
  assert.equal(passSecret("too-short"), null);
  const s = browser();
  assert.deepEqual(await enterFromArtistOs({ token: await makePass(), secret: null, admin, session: s, switchOk: false }), stopped("off"));
  assert.equal(await who(s), null);
});

test("browsers can't touch the tables or the function, signed in or not", async () => {
  const s = browser();
  assert.deepEqual(await enter(await makePass(), s), { status: "ok" });
  for (const c of [browser(), s]) {
    for (const t of ["artist_os_links", "artist_os_used_passes"]) assert.equal((await c.from(t).select()).error?.code, "42501", t);
    const r = await c.rpc("claim_artist_os_pass", {
      p_pass_id: randomUUID(),
      p_expires_at: new Date().toISOString(),
      p_artist_os_user_id: randomUUID(),
      p_email: newEmail("x"),
      p_email_confirmed: true,
      p_current_user_id: null,
      p_switch_ok: true,
    });
    assert.equal(r.error?.code, "42501");
  }
});

test("old used ids are cleared out, recent ones are kept", async () => {
  const [old, recent] = [randomUUID(), randomUUID()];
  const ago = (min: number) => new Date(Date.now() - min * 60_000).toISOString();
  const ins = await admin.from("artist_os_used_passes").insert([
    { pass_id: old, expires_at: ago(120) },
    { pass_id: recent, expires_at: ago(5) },
  ]);
  assert.equal(ins.error, null);
  assert.deepEqual(await enter(await makePass()), { status: "ok" });
  const { data } = await admin.from("artist_os_used_passes").select("pass_id").in("pass_id", [old, recent]);
  assert.deepEqual(data?.map((r) => r.pass_id), [recent]);
});

test("a failure is logged as a step and a code only: no email, no pass", async () => {
  const email = newEmail("log");
  const noService = createClient(DB, ANON, opts); // refused by the database
  const lines: string[] = [];
  const token = await makePass({ email });
  const r = await enterFromArtistOs({ token, secret, admin: noService, session: browser(), switchOk: false, log: (...a) => lines.push(a.join(" ")) });
  assert.deepEqual(r, stopped("error"));
  assert.deepEqual(lines, ["claim 42501"]);
  assert.deepEqual(logged, []); // and nothing failed in the tests above
});
