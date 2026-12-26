// Fan survey checks against the LOCAL Supabase (migration 0016): who can see and
// change what, and that answers go to the right fan. Makes throwaway artists and
// fans, then deletes them. Sends nothing.
// Run: npm run test:surveys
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

const run = Date.now().toString(36);
const password = `test-${randomUUID()}`;
async function makeArtist(tag) {
  const email = `survey-${tag}-${run}@funnel.test`;
  const { user } = must(await admin.auth.admin.createUser({ email, password, email_confirm: true }));
  const client = createClient(URL, ANON, opts);
  must(await client.auth.signInWithPassword({ email, password }));
  return { id: user.id, client };
}
const makeFan = async (artist, name) => must(await admin.from("fan_contacts").insert({ artist_id: artist.id, email: `${name}-${run}@fan.test`, name, source: "import", consent_text: "test" }).select("id, city").single());
// A welcome email that went to this fan. Its id is the key in their link.
const makeMessage = async (artist, fan) => must(await admin.from("email_messages").insert({ artist_id: artist.id, fan_id: fan.id, kind: "welcome", subject: "s", body: "b", button_label: "", button_url: "", status: "sent" }).select("id").single()).id;

const questions = [{ id: randomUUID(), kind: "yesno", text: "Yes?", help: "", options: [], must: false }];
const said = (a) => [{ id: questions[0].id, q: "Yes?", a: [a] }];
const answer = async (survey, message, answers, city = "") => must(await admin.rpc("survey_answer", { p_survey: survey, p_message: message, p_answers: answers, p_city: city }));
const open = async (survey, message = null) => must(await admin.rpc("survey_open", { p_survey: survey, p_message: message }));

const a = await makeArtist("a");
const b = await makeArtist("b");
try {
  // ---------- the artist's side ----------
  const made = await a.client.from("surveys").insert({ title: "Mine", questions }).select("id, artist_id, version").single();
  check("an artist can make a survey, and it's theirs from the session", made.data?.artist_id === a.id, made.error?.message);
  const id = made.data.id;
  check("they can't make one for somebody else", !!(await a.client.from("surveys").insert({ title: "x", artist_id: b.id })).error);
  check("other artists can't see it", must(await b.client.from("surveys").select("id").eq("id", id)).length === 0);
  check("or change it", must(await b.client.from("surveys").update({ title: "hacked" }).eq("id", id).select("id")).length === 0);
  check("or delete it", must(await b.client.from("surveys").delete().eq("id", id).select("id")).length === 0);
  check("it can't be handed to another artist", !!(await a.client.from("surveys").update({ artist_id: b.id }).eq("id", id)).error);
  check("signed-out visitors can't read surveys or answers", !!(await anon.from("surveys").select("id")).error && !!(await anon.from("survey_answers").select("id")).error);
  const save = (version, title) => a.client.from("surveys").update({ title, version: version + 1 }).eq("id", id).eq("version", version).select("version");
  check("saving goes up a version", must(await save(0, "Mine 2"))[0]?.version === 1);
  check("a second tab with the old version changes nothing", must(await save(0, "Old tab")).length === 0);
  check("a link that isn't a web address is refused", !!(await a.client.from("surveys").update({ link_url: "javascript:alert(1)" }).eq("id", id)).error);

  // ---------- only the server can open and answer ----------
  for (const [who, client] of [["signed-out visitors", anon], ["artists", a.client]]) {
    const o = await client.rpc("survey_open", { p_survey: id, p_message: null });
    const s = await client.rpc("survey_answer", { p_survey: id, p_message: randomUUID(), p_answers: said("Yes"), p_city: "" });
    check(`${who} can't call the survey functions themselves`, !!o.error && !!s.error);
  }

  // ---------- the fan's side ----------
  const amy = await makeFan(a, "amy");
  const ben = await makeFan(a, "ben");
  const zoe = await makeFan(b, "zoe");
  const amyLink = await makeMessage(a, amy);
  const amyLater = await makeMessage(a, amy);
  const benLink = await makeMessage(a, ben);
  const zoeLink = await makeMessage(b, zoe);

  const seen = await open(id, amyLink);
  check("a fan's link opens the survey and knows it's a fan", seen.fan === true && seen.answered === false && seen.title === "Mine 2" && seen.closed === false);
  check("it gives away no name, address or answers", !/amy|fan\.test|"a":/i.test(JSON.stringify(seen)), JSON.stringify(seen));
  check("with no key, or a made-up one, it isn't a fan", (await open(id)).fan === false && (await open(id, randomUUID())).fan === false);
  check("another artist's fan isn't a fan here", (await open(id, zoeLink)).fan === false && (await answer(id, zoeLink, said("Yes"))) === "no fan");
  check("a survey that doesn't exist opens nothing", (await open(randomUUID(), amyLink)) === null);

  check("a fan can answer", (await answer(id, amyLink, said("Yes"), " Sydney ")) === "saved");
  check("their city goes on the fan list", must(await admin.from("fan_contacts").select("city").eq("id", amy.id).single()).city === "Sydney");
  check("answering again from a later email replaces it", (await answer(id, amyLater, said("No"))) === "saved");
  check("and an empty city changes nothing", must(await admin.from("fan_contacts").select("city").eq("id", amy.id).single()).city === "Sydney");
  await answer(id, benLink, said("Yes"));
  const rows = must(await a.client.from("survey_answers").select("answers, fan_contacts(name)").eq("survey_id", id));
  const mine = Object.fromEntries(rows.map((r) => [r.fan_contacts.name, r.answers[0].a[0]]));
  check("the artist sees one set of answers per fan, by name", rows.length === 2 && mine.amy === "No" && mine.ben === "Yes", JSON.stringify(rows));
  check("the survey counts them", must(await a.client.from("surveys").select("survey_answers(count)").eq("id", id).single()).survey_answers[0].count === 2);
  check("once answered, the link says so", (await open(id, amyLink)).answered === true);
  check("other artists can't see the answers", must(await b.client.from("survey_answers").select("id")).length === 0);
  check("not even the artist can write or change an answer", !!(await a.client.from("survey_answers").insert({ survey_id: id, artist_id: a.id, fan_id: ben.id, answers: [] })).error && !!(await a.client.from("survey_answers").update({ answers: [] }).eq("survey_id", id)).error);

  // ---------- closing, removing ----------
  must(await a.client.from("surveys").update({ closed_at: new Date().toISOString() }).eq("id", id));
  check("a closed survey takes no answers, and says it's closed", (await answer(id, benLink, said("No"))) === "closed" && (await open(id, benLink)).closed === true);
  must(await a.client.from("surveys").update({ closed_at: null }).eq("id", id));
  must(await admin.from("fan_contacts").delete().eq("id", ben.id));
  check("removing a fan removes their answers", must(await a.client.from("survey_answers").select("id").eq("survey_id", id)).length === 1);
  check("and their link stops working", (await answer(id, benLink, said("Yes"))) === "no fan");
  must(await a.client.from("surveys").delete().eq("id", id));
  check("deleting a survey deletes its answers", must(await admin.from("survey_answers").select("id").eq("survey_id", id)).length === 0);
} finally {
  await admin.auth.admin.deleteUser(a.id);
  await admin.auth.admin.deleteUser(b.id);
}
check("deleting an artist takes their surveys too", must(await admin.from("surveys").select("id").in("artist_id", [a.id, b.id])).length === 0);

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
