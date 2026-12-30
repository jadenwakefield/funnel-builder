// Phone alert checks against the LOCAL Supabase (migration 0017): who gets told
// about whom, and that alerts can't be lost, doubled or read by anyone else.
// Makes throwaway artists and fans, then deletes them. Sends nothing.
// Run: npm run test:alerts (with nobody else joining at the same time)
import { createClient } from "@supabase/supabase-js";
import { createHash, randomUUID } from "node:crypto";

const URL = process.env.NEXT_PUBLIC_SUPABASE_URL;
const ANON = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const SERVICE = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!URL || !ANON || !SERVICE) throw new Error("Missing env: run with --env-file=.env.local");
if (!/^http:\/\/(127\.0\.0\.1|localhost)[:/]/.test(URL)) throw new Error(`Refusing to run against a non-local database: ${URL}`);

const opts = { auth: { persistSession: false, autoRefreshToken: false } };
const admin = createClient(URL, SERVICE, opts);
const anon = createClient(URL, ANON, opts);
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
const password = `test-${randomUUID()}`;
async function makeArtist(tag) {
  const email = `alerts-${tag}-${run}@funnel.test`;
  const { user } = must(await admin.auth.admin.createUser({ email, password, email_confirm: true }));
  const client = createClient(URL, ANON, opts);
  must(await client.auth.signInWithPassword({ email, password }));
  return { id: user.id, client };
}
const makeFan = async (artist, name, source = "funnel") => must(await admin.from("fan_contacts").insert({ artist_id: artist.id, email: `${name}-${run}@fan.test`, name, source, consent_text: "test" }).select("id").single()).id;
const hash = (s) => createHash("sha256").update(s).digest("hex");
const code = async (artist) => {
  const h = hash(randomUUID());
  must(await admin.rpc("phone_alert_code", { p_artist: artist.id, p_hash: h }));
  return h;
};
const connect = async (h, chat, name = "Jo") => must(await admin.rpc("phone_alert_connect", { p_hash: h, p_chat: chat, p_name: name }));
const claim = async () => must(await admin.rpc("fan_alerts_claim"));
const waiting = async (artist) => must(await admin.from("fan_alerts").select("fan_id").eq("artist_id", artist.id)).length;
const rested = (artist) => admin.from("phone_alerts").update({ last_alert_at: null }).eq("artist_id", artist.id); // skip the 5 seconds
const chatA = 9_000_000_001;
const chatB = 9_000_000_002;

const a = await makeArtist("a");
const b = await makeArtist("b");
try {
  // ---------- connecting ----------
  await makeFan(a, "before");
  check("with no phone connected, nothing is queued", (await waiting(a)) === 0);
  const old = await code(a);
  const now = await code(a);
  check("a newer link replaces the older one", (await connect(old, chatA)) === false);
  must(await admin.from("phone_alerts").update({ code_until: new Date(Date.now() - 1000).toISOString() }).eq("artist_id", a.id));
  check("a link that ran out does nothing", (await connect(now, chatA)) === false);
  const good = await code(a);
  check("a good link connects the phone", (await connect(good, chatA, " Jaden ")) === true);
  check("and works once only", (await connect(good, chatB)) === false);
  await connect(await code(b), chatB, "Bee");

  // ---------- who can see what ----------
  const mine = must(await a.client.from("phone_alerts").select("chat_name, connected_at"));
  check("an artist sees their own phone only", mine.length === 1 && mine[0].chat_name === "Jaden", JSON.stringify(mine));
  check("but not the chat id or code", !!(await a.client.from("phone_alerts").select("chat_id")).error && !!(await a.client.from("phone_alerts").select("code_hash")).error);
  check("they can't change it themselves", !!(await a.client.from("phone_alerts").update({ chat_id: 1 }).eq("artist_id", a.id)).error);
  check("signed-out visitors see nothing", !!(await anon.from("phone_alerts").select("chat_name")).error && !!(await anon.from("fan_alerts").select("fan_id")).error);
  for (const [who, client] of [["signed-out visitors", anon], ["artists", a.client]]) {
    const tries = await Promise.all([
      client.rpc("phone_alert_code", { p_artist: b.id, p_hash: "x" }),
      client.rpc("phone_alert_connect", { p_hash: "x", p_chat: 1, p_name: "x" }),
      client.rpc("phone_alert_off", { p_artist: b.id, p_chat: null }),
      client.rpc("fan_alerts_claim"),
      client.rpc("fan_alerts_done", { p_fans: [] }),
    ]);
    check(`${who} can't call the alert functions`, tries.every((t) => t.error));
  }

  // ---------- alerts ----------
  const amy = await makeFan(a, "amy");
  await makeFan(a, "uploaded", "import");
  check("a new fan is queued, an uploaded one isn't", (await waiting(a)) === 1);
  const first = await claim();
  check("the alert goes to that artist's phone, with that fan", first?.chat === chatA && first.ids[0] === amy && first.fans[0].name === "amy" && first.total === 3, JSON.stringify(first));
  check("it isn't handed out twice", (await claim()) === null);
  await makeFan(a, "ben");
  await makeFan(a, "cat");
  check("fans right after it wait a moment", (await claim())?.wait === true);
  await rested(a);
  const both = await claim();
  check("then share one message, in order", both?.fans?.map((f) => f.name).join() === "ben,cat", JSON.stringify(both));
  must(await admin.rpc("fan_alerts_done", { p_fans: both.ids }));
  check("a message that went is finished with", (await waiting(a)) === 1);
  must(await admin.from("fan_alerts").update({ wait_until: new Date(Date.now() - 1000).toISOString() }).eq("fan_id", amy));
  await rested(a);
  check("one that didn't go comes round again", (await claim())?.ids?.[0] === amy);
  must(await admin.from("fan_contacts").delete().eq("id", amy));
  check("removing a fan removes their waiting alert", (await waiting(a)) === 0);

  // ---------- "I make music too" (0023) ----------
  const tick = async (id) => must(await admin.rpc("fan_makes_music", { p_token: must(await admin.from("fan_contacts").select("unsubscribe_token").eq("id", id).single()).unsubscribe_token, p_funnel_id: null, p_from: "DM" }));
  must(await admin.from("fan_alerts").delete().eq("artist_id", a.id));
  const hal = await makeFan(a, "hal");
  await tick(hal);
  await rested(a);
  const music = await claim();
  check("a new fan who ticks it: one alert that says so", music?.ids?.length === 1 && music.fans[0].music === true && music.fans[0].known === false, JSON.stringify(music));
  must(await admin.rpc("fan_alerts_done", { p_fans: music.ids }));
  await tick(hal);
  check("ticking it again is quiet", (await waiting(a)) === 0);
  const ivy = await makeFan(a, "ivy", "import");
  await tick(ivy);
  await rested(a);
  const known = await claim();
  check("a fan already on the list who ticks it sets one off too", known?.ids?.[0] === ivy && known.fans[0].known === true, JSON.stringify(known));
  must(await admin.rpc("fan_alerts_done", { p_fans: known.ids }));
  check("nobody else can tick it for them", !!(await anon.rpc("fan_makes_music", { p_token: randomUUID(), p_funnel_id: null, p_from: "" })).error && !!(await a.client.rpc("fan_makes_music", { p_token: randomUUID(), p_funnel_id: null, p_from: "" })).error);

  // ---------- several senders at once ----------
  await rested(a);
  await rested(b);
  await makeFan(a, "dan");
  await makeFan(b, "eve");
  const got = (await Promise.all(Array.from({ length: 8 }, claim))).filter((x) => x?.ids);
  check("eight senders at once give each artist one alert, their own", got.length === 2 && got.find((x) => x.chat === chatA)?.fans[0].name === "dan" && got.find((x) => x.chat === chatB)?.fans[0].name === "eve", JSON.stringify(got));

  // ---------- many, old, off ----------
  must(await admin.rpc("fan_alerts_done", { p_fans: got.flatMap((x) => x.ids) }));
  must(await admin.from("fan_contacts").insert(Array.from({ length: 25 }, (_, i) => ({ artist_id: a.id, email: `rush${i}-${run}@fan.test`, consent_text: "test" }))));
  await rested(a);
  const rush = await claim();
  check("a rush is one message that names ten", rush?.ids?.length === 25 && rush.fans.length === 10);
  must(await admin.from("fan_alerts").update({ created_at: new Date(Date.now() - 25 * 3600_000).toISOString(), wait_until: new Date(0).toISOString() }).eq("artist_id", a.id));
  await rested(a);
  check("alerts over a day old are dropped", (await claim()) === null && (await waiting(a)) === 0);
  await makeFan(a, "fay");
  check("turning it off from the phone works", must(await admin.rpc("phone_alert_off", { p_artist: null, p_chat: chatA })) === true && (await waiting(a)) === 0);
  await makeFan(a, "gus");
  check("and nothing is queued after that", (await waiting(a)) === 0);
  check("the other artist's phone is still connected", must(await b.client.from("phone_alerts").select("connected_at"))[0].connected_at !== null);
} finally {
  await admin.auth.admin.deleteUser(a.id);
  await admin.auth.admin.deleteUser(b.id);
}
check("deleting an artist takes their phone and alerts too", must(await admin.from("phone_alerts").select("artist_id").in("artist_id", [a.id, b.id])).length === 0);

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
