// Fan paths against the LOCAL Supabase (migration 0018): who gets which email by
// what they answered, applications, listening parties, and the AI's allowance.
// Dates are moved instead of waited for. Makes throwaway artists and fans, then
// deletes them. Sends nothing: it plays the part of the sender itself.
// Run: npm run test:paths
import { createClient } from "@supabase/supabase-js";
import { randomUUID } from "node:crypto";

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

// This plays the sender, so it must not pick up a real email waiting to go.
const waiting = must(await admin.from("email_messages").select("id").in("status", ["queued", "sending"]).limit(1));
if (waiting.length) throw new Error("There are emails waiting in this database. Send or stop them first.");

const run = Date.now().toString(36);
const password = `test-${randomUUID()}`;
async function makeArtist(tag) {
  const { user } = must(await admin.auth.admin.createUser({ email: `paths-${tag}-${run}@funnel.test`, password, email_confirm: true }));
  const client = createClient(URL, ANON, opts);
  must(await client.auth.signInWithPassword({ email: `paths-${tag}-${run}@funnel.test`, password }));
  return { id: user.id, client };
}
const fan = async (artist, name) => ({ name, ...must(await admin.from("fan_contacts").insert({ artist_id: artist.id, email: `${name}-${run}@fan.test`, name, source: "import", consent_text: "test" }).select("id, unsubscribe_token").single()) });
const key = (f) => f.unsubscribe_token;
const hours = (n) => new Date(Date.now() + n * 3_600_000).toISOString();
// Everything waiting goes out: "amy:subject ben:subject".
const flush = async () => {
  const out = [];
  for (let m = must(await admin.rpc("email_claim")); m; m = must(await admin.rpc("email_claim"))) {
    must(await admin.rpc("email_sent", { p_results: m.messages.map((x) => ({ id: x.id, provider: `p-${x.id}` })) }));
    out.push(...m.messages);
  }
  return out;
};
const list = (messages) => messages.map((m) => `${m.to.split("-")[0]}:${m.subject}`).sort().join(" ");

const a = await makeArtist("a");
const b = await makeArtist("b");
try {
  must(await a.client.rpc("save_email_account", { p_from_name: "Ay", p_reply_to: `a-${run}@example.com`, p_address: "" }));
  must(await b.client.rpc("save_email_account", { p_from_name: "Bee", p_reply_to: `b-${run}@example.com`, p_address: "" }));
  const [amy, ben, cat, zoe] = await Promise.all([fan(a, "amy"), fan(a, "ben"), fan(a, "cat"), fan(b, "zoe")]);

  // ---------- emails chosen by answers ----------
  const q = { id: randomUUID(), kind: "one", text: "Listen or make?", help: "", options: ["Listen", "Make", "Both"], must: true };
  const survey = must(await a.client.from("surveys").insert({ title: "Who are you", questions: [q] }).select("id").single()).id;
  const answer = async (id, f, ...said) => must(await admin.rpc("survey_answer", { p_survey: id, p_message: key(f), p_answers: [{ id: q.id, q: q.text, a: said }], p_city: "" }));
  const funnel = must(await a.client.from("funnels").insert({ name: "Paths", slug: `paths-${run}` }).select("id").single()).id;
  const words = (subject, wait, more = {}) => ({ id: randomUUID(), wait, subject, body: "Hi {name}", button_label: "", button_url: "", song_title: "", song_cover: "", song_url: "", who: null, ...more });
  const who = (any, rest = false) => ({ survey, q: q.id, any, rest });
  const emails = [
    words("hello", 0),
    words("ask", 1, { button_label: "Answer", button_url: `https://x.test/s/${survey}` }),
    words("listeners", 2, { who: who(["Listen"], true) }),
    words("makers", 2, { who: who(["Make", "Both"]) }),
    words("last", 3),
  ];
  must(await a.client.rpc("email_sequence_save", { p_funnel_id: funnel, p_emails: emails, p_version: 0 }));
  must(await a.client.rpc("email_sequence_on", { p_funnel_id: funnel, p_version: 1 }));
  const join = async (f) => must(await admin.rpc("email_sequence_join", { p_funnel_id: funnel, p_token: key(f), p_gift: "" }));
  const went = async (days = 0) => {
    const back = (t) => t && new Date(Date.parse(t) - days * 86_400_000).toISOString();
    for (const x of must(await admin.from("email_sequence_fans").select("fan_id, since, next_at").eq("funnel_id", funnel))) {
      must(await admin.from("email_sequence_fans").update({ since: back(x.since), next_at: back(x.next_at) }).eq("funnel_id", funnel).eq("fan_id", x.fan_id));
    }
    must(await admin.rpc("email_sequence_due"));
    return list(await flush());
  };
  for (const f of [amy, ben, cat]) await join(f);
  check("everyone gets the first email", (await went()) === "amy:hello ben:hello cat:hello");
  await answer(survey, amy, "Listen");
  await answer(survey, ben, "Both");
  check("the survey's email only goes to who hasn't answered", (await went(1)) === "cat:ask");
  check("listeners and makers each get their own", (await went(1)) === "amy:listeners ben:makers");
  check("no answer counts as a listener when the artist ticked it", (await went(1)) === "cat:listeners");
  await answer(survey, cat, "Make");
  const late = await went(2);
  check("answering late brings in the email for that answer; the others, 3 days on, get their last", late === "amy:last ben:last cat:makers", late);
  check("which has its own wait after that", (await went(1)) === "");
  check("then the last one for them too", (await went(2)) === "cat:last");
  check("and nobody is sent anything twice", (await went(30)) === "");

  // The numbers an artist sees before sending, and what's sent.
  const fits = async (f, w, url = "") => must(await a.client.rpc("email_fits", { p_fan: f.id, p_who: w, p_url: url }));
  check("one-off emails use the same rule", (await fits(amy, who(["Listen"]))) === true && (await fits(ben, who(["Listen"]))) === false && (await fits(ben, null)) === true);
  check("other artists can't look at my fans' answers with it", must(await b.client.rpc("email_fits", { p_fan: amy.id, p_who: who(["Listen"]), p_url: "" })) === false);

  // ---------- applications ----------
  const app = must(await a.client.from("surveys").insert({ title: "Custom song", questions: [q], purpose: "application", price: "From $500" }).select("id").single()).id;
  check("an application can't be turned into a survey, or the other way", !!(await a.client.from("surveys").update({ purpose: "survey" }).eq("id", app)).error);
  check("its price can change", !(await a.client.from("surveys").update({ price: "From $600" }).eq("id", app)).error);
  check("the fan sees the price", must(await admin.rpc("survey_open", { p_survey: app, p_message: key(amy) })).price === "From $600");
  await answer(app, amy, "Both");
  await answer(app, ben, "Make");
  await answer(app, cat, "Make");
  const got = must(await a.client.from("survey_answers").select("id, fan_id").eq("survey_id", app));
  const of = (f) => got.find((x) => x.fan_id === f.id).id;
  const decide = (client, id, yes, more = {}) => client.rpc("application_decide", { p_answer: id, p_yes: yes, p_subject: yes ? "yes" : "no", p_body: "Hi {name}", p_label: yes ? "Book" : "", p_url: yes ? "https://x.test/book" : "", ...more });
  check("only the artist it's for can answer it", (await decide(b.client, of(amy), true)).error?.message === "not found" && !!(await decide(anon, of(amy), true)).error);
  check("a link that isn't a web address is refused, and nothing is decided", (await decide(a.client, of(amy), true, { p_url: "javascript:alert(1)" })).error?.message === "bad link" && (await flush()).length === 0);
  check("yes and no both go through", !(await decide(a.client, of(amy), true)).error && !(await decide(a.client, of(ben), false)).error);
  const replies = await flush();
  check("each fan gets their own answer, the yes with its link", list(replies) === "amy:yes ben:no" && replies.find((m) => m.subject === "yes").button_url === "https://x.test/book", list(replies));
  check("it can't be answered twice", (await decide(a.client, of(amy), false)).error?.message === "already decided" && (await flush()).length === 0);
  check("the fan can't change it once it's decided", (await answer(app, amy, "Listen")) === "decided");
  must(await admin.from("fan_contacts").update({ unsubscribed_at: new Date().toISOString() }).eq("id", cat.id));
  check("a fan who left isn't emailed", (await decide(a.client, of(cat), true)).error?.message === "fan left" && (await flush()).length === 0);
  check("and stays unanswered, so the artist can write to them", must(await a.client.from("survey_answers").select("decision").eq("id", of(cat)).single()).decision === null);
  must(await admin.from("fan_contacts").update({ unsubscribed_at: null }).eq("id", cat.id));
  const plain = must(await a.client.from("survey_answers").select("id").eq("survey_id", survey).limit(1))[0].id;
  check("an ordinary survey can't be answered yes or no", (await decide(a.client, plain, true)).error?.message === "not found");

  // ---------- listening parties ----------
  const party = must(await a.client.from("events").insert({ title: "First listen", starts_at: hours(48), watch_url: "https://youtu.be/x" }).select("id").single()).id;
  const move = async (starts_at, more = {}) => must(await admin.from("events").update({ starts_at, ...more }).eq("id", party));
  const save = async (f) => must(await admin.rpc("event_save", { p_event: party, p_key: key(f) }));
  const watch = async (f) => must(await admin.rpc("event_watch", { p_event: party, p_key: key(f) }));
  const mail = async (m, f = null) => must(await admin.rpc("event_mail", { p_event: party, p_mail: m, p_key: f && key(f), p_subject: m, p_body: "Hi {name}", p_label: "Go", p_url: `https://x.test/e/${party}` }));
  const due = async () => must(await admin.rpc("event_due")).filter((d) => d.event_id === party).map((d) => d.mail).join();
  const savedAt = async (f, at) => must(await admin.from("event_fans").update({ saved_at: at }).eq("event_id", party).eq("fan_id", f.id));

  check("other artists can't see or change a party", must(await b.client.from("events").select("id").eq("id", party)).length === 0 && must(await b.client.from("events").update({ title: "x" }).eq("id", party).select("id")).length === 0);
  check("visitors can't read parties or who's coming", !!(await anon.from("events").select("id")).error && !!(await anon.from("event_fans").select("fan_id")).error);
  check("only the server can save spots or open the door", (await Promise.all(["event_open", "event_save", "event_watch"].map((f) => a.client.rpc(f, { p_event: party, p_key: key(amy) })))).every((r) => r.error));
  check("artists can't add fans to it themselves", !!(await a.client.from("event_fans").insert({ event_id: party, fan_id: amy.id, artist_id: a.id })).error);
  check("a fan saves a spot once", (await save(amy)) === "saved" && (await save(amy)) === "already");
  check("another artist's fan can't", (await save(zoe)) === "no fan");
  check("the spot email goes to them alone, once", (await mail("saved", amy)) === 1 && (await mail("saved", amy)) === 0 && list(await flush()) === "amy:saved");
  check("the watch link stays shut before the day, and the page doesn't give it away", (await watch(amy)) === null && !JSON.stringify(must(await admin.rpc("event_open", { p_event: party, p_key: key(amy) }))).includes("youtu.be"));
  await save(ben);
  check("two days out, no reminders are due", (await due()) === "");

  await move(hours(23));
  await savedAt(amy, hours(-30));
  await savedAt(ben, hours(-0.1)); // after the day-before email would have gone
  check("the day before, one is due", (await due()) === "day");
  check("it goes to who had saved by then, once", (await mail("day")) === 1 && (await mail("day")) === 0 && list(await flush()) === "amy:day");
  check("then nothing is due until the hour", (await due()) === "");
  await move(hours(0.9));
  await savedAt(ben, hours(-3));
  check("an hour before, everyone with a spot is reminded", (await due()) === "hour" && (await mail("hour")) === 2 && list(await flush()) === "amy:hour ben:hour");
  await mail("day");
  await flush();
  must(await admin.from("email_messages").delete().eq("event_id", party).eq("event_mail", "hour"));
  await mail("hour");
  must(await admin.from("email_messages").update({ expires_at: hours(-1) }).eq("event_id", party).eq("event_mail", "hour").eq("status", "queued"));
  check("a reminder that's too late isn't sent", list(await flush()) === "");

  await move(hours(-0.1));
  check("once it starts, the link opens for a fan, but not a stranger", (await watch(amy)) === "https://youtu.be/x" && must(await admin.rpc("event_watch", { p_event: party, p_key: randomUUID() })) === null);
  await move(hours(-3), { replay_url: "https://youtu.be/replay" });
  check("after it ends, spots close and the link is the replay", (await save(cat)) === "closed" && (await watch(ben)) === "https://youtu.be/replay");
  check("the replay only goes to who missed it", (await mail("replay")) === 1 && list(await flush()) === "ben:replay");
  check("and nobody can be sent it twice", (await mail("replay")) === 0);
  await move(hours(48), { closed_at: new Date().toISOString() });
  check("a party that's called off sends nothing", (await due()) === "" && (await mail("day")) === 0 && (await save(cat)) === "closed");

  // ---------- a fan the page knows ----------
  const hello = async (k) => must(await admin.rpc("fan_hello", { p_slug: `paths-${run}`, p_key: k }));
  check("a page that isn't live knows nobody", (await hello(key(amy))) === null);
  must(await admin.from("funnels").update({ published: { theme: {} }, published_at: new Date().toISOString() }).eq("id", funnel));
  const known = await hello(key(amy));
  check("a live one knows what they've done, but the key gives away no name", known.surveys.length === 2 && known.parties.length === 1 && known.name === "" && !JSON.stringify(known).includes("amy"), JSON.stringify(known));
  check("another artist's fan is a stranger here", (await hello(key(zoe))) === null);
  check("visitors can't ask the database directly", !!(await anon.rpc("fan_hello", { p_slug: `paths-${run}`, p_key: key(amy) })).error);

  // ---------- the AI's allowance ----------
  const start = async (who_, limit) => must(await admin.rpc("ai_start", { p_artist: who_.id, p_limit: limit }));
  check("the AI stops at the limit, for that artist only", !!(await start(a, 2)) && !!(await start(a, 2)) && (await start(a, 2)) === null && !!(await start(b, 2)));
  must(await admin.from("ai_uses").update({ created_at: hours(-31 * 24) }).eq("artist_id", a.id));
  check("and starts again after 30 days", !!(await start(a, 2)));
  check("artists can't give themselves more", !!(await a.client.rpc("ai_start", { p_artist: a.id, p_limit: 999 })).error && !!(await a.client.from("ai_uses").delete().eq("artist_id", a.id)).error);
  must(await a.client.from("artist_about").insert({ artist_id: a.id, about: "Mine" }));
  check("what an artist wrote about themself is theirs alone", must(await b.client.from("artist_about").select("about")).length === 0 && !!(await anon.from("artist_about").select("about")).error);
} finally {
  await admin.auth.admin.deleteUser(a.id);
  await admin.auth.admin.deleteUser(b.id);
}
const left = await Promise.all(["events", "event_fans", "surveys", "ai_uses", "fan_contacts"].map(async (t) => must(await admin.from(t).select("artist_id").in("artist_id", [a.id, b.id])).length));
check("deleting an artist takes all of it", left.every((n) => n === 0), left.join());

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
