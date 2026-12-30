// Kit sync checks, start to finish (migration 0022): a pretend Kit in here, the
// real builder, and the LOCAL Supabase. Makes throwaway artists and fans, then
// deletes them. Nothing goes to the real Kit.
// Run the builder with KIT_API_URL=http://127.0.0.1:3500, then: npm run test:kit
// (BUILDER_URL if it isn't on http://localhost:3000)
import { createClient } from "@supabase/supabase-js";
import { randomUUID } from "node:crypto";
import { createServer } from "node:http";
import { seal } from "../src/lib/kit/seal.ts";

const URL_ = process.env.NEXT_PUBLIC_SUPABASE_URL;
const ANON = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const SERVICE = process.env.SUPABASE_SERVICE_ROLE_KEY;
const BUILDER = process.env.BUILDER_URL ?? "http://localhost:3000";
if (!URL_ || !ANON || !SERVICE) throw new Error("Missing env: run with --env-file=.env.local");
if (![URL_, BUILDER].every((u) => /^http:\/\/(127\.0\.0\.1|localhost)[:/]/.test(u))) throw new Error("Refusing to run against anything but this computer");

const opts = { auth: { persistSession: false, autoRefreshToken: false } };
const admin = createClient(URL_, SERVICE, opts);
const anon = createClient(URL_, ANON, opts);
let pass = 0;
let fail = 0;
const check = (name, ok, detail = "") => {
  if (ok) pass++;
  else fail++;
  console.log(`${ok ? "ok  " : "FAIL"} ${name}${!ok && detail ? ` (${detail})` : ""}`);
};
const must = ({ data, error }) => {
  if (error) throw new Error(error.message);
  return data;
};
const run = Date.now().toString(36);
const mail = (name) => `${name}-${run}@fan.test`;
const ago = (hours) => new Date(Date.now() - hours * 3600_000).toISOString();

// ---------- the pretend Kit ----------
const FAN_FORM = 11;
const ARTIST_FORM = 22;
const people = new Map(); // email -> person
let nextId = 1;
let refuse = 0; // a status to answer everything with
let writes = 0;
const inKit = (name, more = {}) => {
  const p = { id: nextId++, email_address: mail(name), first_name: name, state: "active", created_at: ago(48), forms: { [FAN_FORM]: ago(48) }, ...more };
  people.set(p.email_address, p);
  return p;
};
const kitServer = createServer(async (req, res) => {
  let body = "";
  for await (const c of req) body += c;
  const url = new URL(req.url, "http://kit");
  const q = url.searchParams;
  const send = (status, json) => res.writeHead(status, { "content-type": "application/json" }).end(json === undefined ? undefined : JSON.stringify(json));
  if (refuse) return send(refuse, { errors: ["no"] });
  if (req.headers["x-kit-api-key"] !== "kit_pretend_key") return send(401, { errors: ["The API key is invalid"] });
  if (req.method === "POST") {
    writes++;
    const off = /^\/subscribers\/(\d+)\/unsubscribe$/.exec(url.pathname);
    if (off) {
      const p = [...people.values()].find((x) => x.id === Number(off[1]));
      if (!p) return send(404, { errors: ["Not Found"] });
      Object.assign(p, { state: "cancelled", canceled_at: new Date().toISOString() });
      return send(204);
    }
    const { email_address, first_name = null } = JSON.parse(body);
    const old = people.get(email_address);
    if (old) old.first_name = first_name;
    else people.set(email_address, { id: nextId++, email_address, first_name, state: "active", created_at: new Date().toISOString(), forms: {} });
    return send(old ? 200 : 201, { subscriber: people.get(email_address) });
  }
  const form = /^\/forms\/(\d+)\/subscribers$/.exec(url.pathname);
  if (!form && url.pathname !== "/subscribers") return send(404, { errors: ["Not Found"] });
  if (q.has("include") && q.get("status") !== "cancelled") return send(422, { errors: ["canceled_at needs cancelled"] });
  const since = q.get("added_after") ?? q.get("created_after");
  const all = [...people.values()]
    .filter((p) => q.get("status") === "all" || p.state === (q.get("status") ?? "active"))
    .filter((p) => !q.has("email_address") || p.email_address === q.get("email_address"))
    .filter((p) => !form || p.forms[form[1]])
    .map(({ forms, canceled_at, ...p }) => ({ ...p, ...(form ? { added_at: forms[form[1]] } : {}), ...(q.get("include") ? { canceled_at } : {}) }))
    .filter((p) => !since || (p.added_at ?? p.created_at) >= since);
  // Like Postgres: newest first puts the ones with no date at the top.
  if (q.get("sort_field") === "cancelled_at") all.sort((x, y) => (y.canceled_at ?? "9").localeCompare(x.canceled_at ?? "9"));
  // Two a page, so going from page to page is tested too.
  const at = Number(q.get("after") ?? 0);
  const more = at + 2 < all.length;
  send(200, { subscribers: all.slice(at, at + 2), pagination: { has_next_page: more, end_cursor: String(at + 2), per_page: 2 } });
});
await new Promise((ok, no) => kitServer.once("error", no).listen(3500, "127.0.0.1", ok));

// ---------- artists, fans and turns ----------
const password = `test-${randomUUID()}`;
async function makeArtist(tag) {
  const email = `kit-${tag}-${run}@funnel.test`;
  const { user } = must(await admin.auth.admin.createUser({ email, password, email_confirm: true }));
  const client = createClient(URL_, ANON, opts);
  must(await client.auth.signInWithPassword({ email, password }));
  return { id: user.id, client };
}
const makeFan = async (artist, name, more = {}) => must(await admin.from("fan_contacts").insert({ artist_id: artist.id, email: mail(name), name, consent_text: "test", ...more }).select("id").single()).id;
const fan = async (artist, name) => must(await admin.from("fan_contacts").select("*").eq("artist_id", artist.id).eq("email", mail(name)).maybeSingle());
const link = async (artist) => must(await admin.from("kit_links").select("*").eq("artist_id", artist.id).single());
const waiting = async (artist) => must(await admin.from("kit_jobs").select("fan_id").eq("artist_id", artist.id)).length;
// The 5-minute timer, without the waiting.
async function turn(artist, { full = false } = {}) {
  must(await admin.from("kit_links").update({ busy_until: ago(1), next_at: ago(1), ...(full ? { full_at: ago(30) } : {}) }).eq("artist_id", artist.id));
  const res = await fetch(`${BUILDER}/api/email/run`, { method: "POST" });
  if (!res.ok) throw new Error(`The builder said ${res.status}. Is it running with KIT_API_URL=http://127.0.0.1:3500?`);
}

const a = await makeArtist("a");
const b = await makeArtist("b");
try {
  // ---------- before anything is picked ----------
  await makeFan(a, "amy");
  await makeFan(a, "bob", { unsubscribed_at: ago(1) }); // left here, still on in Kit
  await makeFan(a, "cat"); // on both
  await makeFan(a, "old", { source: "import", created_at: ago(100), last_joined_at: ago(100), opted_in_at: ago(100) }); // left in Kit
  await makeFan(a, "rej", { last_joined_at: ago(2) }); // left in Kit, then joined here
  await makeFan(a, "bad", { email_status: "bounced" });
  await makeFan(b, "bee");
  inKit("bob");
  inKit("cat", { first_name: "Catherine" });
  inKit("old", { state: "cancelled", canceled_at: ago(200) });
  inKit("rej", { state: "cancelled", canceled_at: ago(5) });
  inKit("web");
  inKit("web2", { first_name: null });
  inKit("coach", { forms: { [ARTIST_FORM]: ago(48) } });
  inKit("gone", { state: "cancelled", canceled_at: ago(5) });
  must(await admin.from("kit_links").insert({ artist_id: a.id, key_sealed: seal("kit_pretend_key", SERVICE, a.id), account_name: "Test" }));
  await turn(a);
  check("connected but no forms picked: nothing moves", writes === 0 && !(await fan(a, "web")) && (await waiting(a)) === 0);

  // ---------- who can see what ----------
  const mine = must(await a.client.from("kit_links").select("account_name, forms, problem"));
  check("an artist sees their own connection", mine.length === 1 && mine[0].account_name === "Test");
  check("but never the key", !!(await a.client.from("kit_links").select("key_sealed")).error);
  check("others can't see it", must(await b.client.from("kit_links").select("account_name")).length === 0 && !!(await anon.from("kit_links").select("account_name")).error);
  check("artists can't write it", !!(await a.client.from("kit_links").update({ everyone: true }).eq("artist_id", a.id)).error);
  for (const [who, client] of [["signed-out visitors", anon], ["artists", a.client]]) {
    const tries = await Promise.all([
      client.rpc("kit_start", { p_artist: a.id, p_everyone: true, p_forms: [] }),
      client.rpc("kit_claim"),
      client.rpc("kit_jobs_take", { p_artist: a.id, p_limit: 5 }),
      client.rpc("kit_job_done", { p_fan: a.id, p_rev: 1 }),
      client.rpc("kit_take", { p_artist: a.id, p_kind: "active", p_rows: [] }),
      client.from("kit_jobs").select("fan_id"),
      client.from("kit_removed").select("email_hash"),
    ]);
    check(`${who} can't call the sync`, tries.every((t) => t.error));
  }

  // ---------- the first sync ----------
  must(await admin.rpc("kit_start", { p_artist: a.id, p_everyone: false, p_forms: [FAN_FORM] }));
  await turn(a);
  check("a fan from here is added to Kit, with their name", people.get(mail("amy"))?.state === "active" && people.get(mail("amy")).first_name === "amy");
  check("someone who left here comes off Kit", people.get(mail("bob")).state === "cancelled");
  check("Kit keeps its own name for someone on both", people.get(mail("cat")).first_name === "Catherine");
  check("a dead address isn't sent to Kit", !people.has(mail("bad")));
  const web = await fan(a, "web");
  check("a fan from the picked form comes here", web?.source === "kit" && web.name === "web" && /^Joined your list in Kit on \d/.test(web.consent_text), JSON.stringify(web));
  check("one with no name too, from the next page", !!(await fan(a, "web2")));
  check("someone on another form doesn't", !(await fan(a, "coach")));
  check("someone who already left in Kit isn't brought in", !(await fan(a, "gone")));
  check("an uploaded fan who left in Kit comes off here", !!(await fan(a, "old")).unsubscribed_at);
  check("and isn't put back in Kit", people.get(mail("old")).state === "cancelled");
  check("someone who joined here after leaving Kit stays on here", !(await fan(a, "rej")).unsubscribed_at);
  check("another artist's fans go nowhere", !people.has(mail("bee")));
  check("everything is done, with no problem", (await waiting(a)) === 0 && (await link(a)).problem === null && !!(await link(a)).full_at);
  const alerts = must(await admin.from("fan_alerts").select("fan_id").eq("artist_id", a.id)).length;
  const mailed = must(await admin.from("email_messages").select("id").eq("fan_id", web.id)).length;
  check("a fan from Kit gets no email from here and buzzes no phone", alerts === 0 && mailed === 0);

  // ---------- settled ----------
  writes = 0;
  await turn(a, { full: true });
  check("with nothing new, nothing is changed in Kit", writes === 0);

  // ---------- day to day ----------
  await makeFan(a, "dan");
  await makeFan(a, "nodate1");
  inKit("nodate1", { state: "cancelled", canceled_at: null });
  inKit("nodate2", { state: "cancelled", canceled_at: null });
  inKit("eve", { created_at: ago(0.1), forms: { [FAN_FORM]: ago(0.1) } });
  Object.assign(people.get(mail("web")), { state: "cancelled", canceled_at: ago(0.05) });
  must(await admin.from("fan_contacts").update({ unsubscribed_at: new Date().toISOString() }).eq("id", (await fan(a, "cat")).id));
  await turn(a);
  check("a new fan here shows up in Kit", people.get(mail("dan"))?.state === "active");
  check("a new sign-up in Kit shows up here", !!(await fan(a, "eve")));
  check("unsubscribing in Kit takes them off here", !!(await fan(a, "web")).unsubscribed_at);
  check("even when Kit doesn't say when", !!(await fan(a, "nodate1")).unsubscribed_at);
  check("unsubscribing here takes them off Kit", people.get(mail("cat")).state === "cancelled");

  // ---------- coming back, and being removed ----------
  Object.assign(people.get(mail("web")), { state: "active", forms: { [FAN_FORM]: new Date(Date.now() + 1000).toISOString() } });
  await new Promise((r) => setTimeout(r, 1200));
  await turn(a);
  check("signing up in Kit again brings them back here", !(await fan(a, "web")).unsubscribed_at);
  must(await a.client.from("fan_contacts").delete().eq("email", mail("eve")));
  await turn(a, { full: true });
  check("a fan the artist removed isn't brought back by Kit", !(await fan(a, "eve")) && people.get(mail("eve")).state === "active");
  Object.assign(people.get(mail("dan")), { state: "complained" });
  await turn(a, { full: true });
  check("pressing spam on an email from Kit stops emails from here", (await fan(a, "dan")).email_status === "complained" && !!(await fan(a, "dan")).unsubscribed_at);
  must(await admin.from("fan_contacts").update({ unsubscribed_at: null, opted_in_at: new Date().toISOString() }).eq("id", (await fan(a, "dan")).id)); // joined again
  await turn(a, { full: true });
  check("joining here again afterwards sticks", !(await fan(a, "dan")).unsubscribed_at);

  // ---------- when Kit says no ----------
  await makeFan(a, "fay");
  refuse = 401;
  await turn(a);
  check("a key Kit has dropped is reported", (await link(a)).problem === "key" && (await waiting(a)) === 1);
  refuse = 0;
  await turn(a);
  check("nobody is lost once it works again", (await link(a)).problem === null && !people.has(mail("fay")));
  must(await admin.from("kit_jobs").update({ wait_until: ago(1) }).eq("artist_id", a.id));
  await turn(a);
  check("and the fan who was waiting goes over", people.get(mail("fay"))?.state === "active");

  // ---------- disconnecting ----------
  must(await admin.from("kit_links").delete().eq("artist_id", a.id));
  writes = 0;
  await makeFan(a, "gus");
  must(await admin.from("fan_contacts").delete().eq("email", mail("fay")));
  await fetch(`${BUILDER}/api/email/run`, { method: "POST" });
  check("disconnected: fans still join and leave, and Kit isn't touched", writes === 0 && !people.has(mail("gus")) && people.get(mail("fay")).state === "active" && !!(await fan(a, "web")));
} finally {
  await Promise.all([a, b].map((x) => admin.auth.admin.deleteUser(x.id)));
  kitServer.close();
}
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
