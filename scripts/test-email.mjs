// The email queue against the LOCAL Supabase (npx supabase start): who gets an
// email, that nobody gets it twice, and that one artist's bad list stops only
// them. Makes two throwaway artists, then deletes them. Sends nothing: it plays
// the part of the sender itself. Run: npm run test:email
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
function check(name, ok, detail = "") {
  if (ok) pass++;
  else fail++;
  console.log(`${ok ? "ok  " : "FAIL"} ${name}${!ok && detail ? ` (${detail})` : ""}`);
}
const must = (r) => {
  if (r.error) throw new Error(r.error.message);
  return r.data;
};

// This plays the sender, so it must not pick up a real email waiting to go.
const waiting = must(await admin.from("email_messages").select("id").in("status", ["queued", "sending"]).limit(1));
if (waiting.length) throw new Error("There are emails waiting in this database. Send or stop them first.");

const run = Date.now().toString(36);
const password = `test-${randomUUID()}`;
async function makeArtist(tag) {
  const email = `mail-${tag}-${run}@funnel.test`;
  const user = must(await admin.auth.admin.createUser({ email, password, email_confirm: true })).user;
  const client = createClient(URL, ANON, opts);
  must(await client.auth.signInWithPassword({ email, password }));
  return { id: user.id, client };
}
const addFans = async (artist, tag, n, more = {}) =>
  must(await admin.from("fan_contacts").insert(Array.from({ length: n }, (_, i) => ({ artist_id: artist.id, email: `${tag}${i}-${run}@example.com`, consent_text: "Yes", ...more }))).select("id, email, unsubscribe_token"));
const draft = async (artist, more = {}) => must(await artist.client.from("emails").insert({ subject: "New song", body: "Hi {name}", ...more }).select("id").single()).id;
const send = (artist, id, fans = null) => artist.client.rpc("send_email", { p_email_id: id, p_fans: fans });
const claim = async () => must(await admin.rpc("email_claim"));
const sent = async (messages) => must(await admin.rpc("email_sent", { p_results: messages.map((m) => ({ id: m.id, provider: `p-${m.id}` })) }));
const report = async (id, type) => must(await admin.rpc("email_event", { p_message: id, p_type: type, p_provider: null, p_detail: type }));
const ago = (minutes) => new Date(Date.now() - minutes * 60_000).toISOString();
const nextStep = async (id) => must(await admin.from("emails").update({ next_batch_at: ago(1) }).eq("id", id));
const email = async (id) => must(await admin.from("emails").select().eq("id", id).single());
const account = async (artist) => must(await admin.from("email_accounts").select().eq("artist_id", artist.id).single());

const a = await makeArtist("a");
const b = await makeArtist("b");
try {
  // Who it's from.
  const d0 = await draft(a);
  const early = await send(a, d0);
  check("can't send before saying who it's from", early.error?.message === "no sender");
  const setup = (who, name = "Artist") => who.rpc("save_email_account", { p_from_name: name, p_reply_to: `Hello-${run}@Example.com `, p_address: "" });
  check("artist can save their sender", !(await setup(a.client)).error && (await account(a)).reply_to === `hello-${run}@example.com`);
  must(await setup(b.client, "Other"));
  check("a sender name can't smuggle in another address", !!(await setup(a.client, 'A" <x@y.com>')).error);
  check("visitors can't save a sender", !!(await setup(anon)).error);
  check("artists see only their own sender", (await a.client.from("email_accounts").select("artist_id")).data?.length === 1);
  check("artists can't unpause themselves", !!(await a.client.from("email_accounts").update({ paused_at: null }).eq("artist_id", a.id)).error);

  // Drafts.
  check("other artists can't read a draft", (await b.client.from("emails").select("id").eq("id", d0)).data?.length === 0);
  check("artists can't mark their own email as sent", !!(await a.client.from("emails").update({ status: "sent" }).eq("id", d0)).error);
  check("other artists can't send it", (await send(b, d0)).error?.message === "email not found");
  check("nobody to send to is said plainly", (await send(a, d0)).error?.message === "nobody to send to");

  // Who gets it, in steps.
  const fans = await addFans(a, "fan", 130);
  await addFans(a, "left", 1, { unsubscribed_at: ago(5) });
  await addFans(a, "dead", 1, { email_status: "bounced" });
  await addFans(b, "theirs", 1);
  const go = await send(a, d0);
  check("goes to subscribed fans with working addresses only", go.data === 130, `${go.data} ${go.error?.message}`);
  check("the same email can't be sent twice", (await send(a, d0)).error?.message === "already sent");
  must(await a.client.from("emails").update({ subject: "Changed" }).eq("id", d0).select());
  check("its words can't change once it's sent", (await email(d0)).subject === "New song");
  check("artists and visitors can't work the queue", !!(await a.client.rpc("email_claim")).error && !!(await anon.rpc("email_claim")).error && !!(await a.client.rpc("email_event", { p_message: randomUUID(), p_type: "bounced", p_provider: null, p_detail: null })).error);

  const [c1, c2] = await Promise.all([claim(), claim()]);
  const first = c1 ?? c2;
  check("the first step is 100 emails, and two senders at once don't both get them", first.messages.length === 100 && (!c1 || !c2), `${c1?.messages.length} ${c2?.messages.length}`);
  check("each one carries what's needed to send it", first.messages.every((m) => m.to.startsWith("fan") && m.token && m.from_name === "Artist" && m.subject === "New song"));
  check("then it waits to see how they land", (await claim()) === null);

  // A cut-off batch comes back whole, under the same id.
  must(await admin.from("email_messages").update({ claimed_at: ago(11) }).eq("batch", first.batch));
  const again = await claim();
  check("a batch that was cut off comes back under the same id", again?.batch === first.batch && again.messages.length === 100);

  // Resend says not now.
  must(await admin.rpc("email_release", { p_ids: again.messages.slice(90).map((m) => m.id), p_wait_seconds: 1800 }));
  await sent(again.messages.slice(0, 90));
  check("held-back emails wait their turn", (await claim()) === null);
  const leaver = fans.find((f) => !again.messages.slice(0, 90).some((m) => m.token === f.unsubscribe_token));
  must(await admin.rpc("fan_unsubscribe", { p_token: leaver.unsubscribe_token, p_confirm: true }));
  const gone = new Set(again.messages.slice(0, 90).map((m) => m.to));
  let repeats = 0;
  let reached = 90;
  for (let i = 0; i < 6; i++) {
    await nextStep(d0);
    const c = await claim();
    if (!c) break;
    for (const m of c.messages) {
      if (gone.has(m.to)) repeats++;
      gone.add(m.to);
    }
    reached += c.messages.length;
    await sent(c.messages);
  }
  check("everyone else gets it, once", reached === 129 && repeats === 0, `${reached} ${repeats}`);
  check("a fan who leaves part-way through doesn't", !gone.has(leaver.email));
  check("then it's marked as sent", (await email(d0)).status === "sent");

  // Reports.
  const msgs = must(await admin.from("email_messages").select("id, fan_id").eq("email_id", d0).eq("status", "sent"));
  const status = async (id) => must(await admin.from("email_messages").select("status").eq("id", id).single()).status;
  const fan = async (id) => must(await admin.from("fan_contacts").select("email_status, unsubscribed_at, unsubscribe_token").eq("id", id).single());
  await report(msgs[0].id, "delivered");
  check("a delivery is recorded", (await status(msgs[0].id)) === "delivered");
  await report(msgs[0].id, "complained");
  await report(msgs[0].id, "delivered");
  const spam = await fan(msgs[0].fan_id);
  check("a spam report stops emails to that fan, and a late report doesn't undo it", (await status(msgs[0].id)) === "complained" && spam.email_status === "complained" && !!spam.unsubscribed_at);
  await report(msgs[1].id, "bounced");
  check("a dead address is never tried again", (await fan(msgs[1].fan_id)).email_status === "bounced");
  must(await admin.rpc("fan_unsubscribe", { p_token: (await fan(msgs[2].fan_id)).unsubscribe_token, p_confirm: true }));
  const stats = must(await a.client.rpc("email_stats")).find((s) => s.email_id === d0);
  check("the artist sees the numbers", stats?.sent === 129 && stats.complained === 1 && stats.bounced === 1 && stats.unsubscribed === 1 && stats.not_sent === 1, JSON.stringify(stats));
  check("other artists don't", must(await b.client.rpc("email_stats")).length === 0);

  // The brake.
  check("a few dead addresses don't pause anyone", (await account(a)).paused_at === null);
  const paused = [];
  for (const m of msgs.slice(3, 9)) paused.push(await report(m.id, "bounced"));
  check("too many do, and it says who, once", paused.filter(Boolean).length === 1 && paused.includes(a.id) && (await account(a)).paused_by === "auto", JSON.stringify(paused));
  check("a paused artist can't send", (await send(a, await draft(a))).error?.message === "sending paused");
  const other = await draft(b);
  check("everyone else still can", (await send(b, other)).data === 1);
  const theirs = await claim();
  check("and theirs go out", theirs?.messages.length === 1 && theirs.messages[0].from_name === "Other");
  await sent(theirs.messages);
  must(await admin.from("email_accounts").update({ paused_at: null, paused_by: null, resumed_at: new Date().toISOString() }).eq("artist_id", a.id));
  check("after a restart, old results don't pause them again", (await report(msgs[20].id, "bounced")) === null);

  // Stop.
  const d2 = await draft(a);
  must(await send(a, d2, fans.slice(40, 60).map((f) => f.id)));
  check("only the fans picked are queued", (await email(d2)).total <= 20 && (await email(d2)).total > 10);
  check("other artists can't stop it", (await b.client.rpc("stop_email", { p_email_id: d2 })).data === false);
  check("the artist can, and nothing more goes", (await a.client.rpc("stop_email", { p_email_id: d2 })).data === true && (await claim()) === null);

  // Welcome emails.
  const [fresh] = await addFans(a, "new", 1);
  const welcome = (token, url = "https://example.com/song.zip") => admin.rpc("email_welcome", { p_token: token, p_subject: "Here it is", p_body: "Hi", p_button_label: "Get it", p_button_url: url });
  check("a new fan gets a welcome", (await welcome(fresh.unsubscribe_token)).data === true);
  check("pressing the button twice doesn't send two", (await welcome(fresh.unsubscribe_token)).data === false);
  for (let i = 0; i < 8; i++) await welcome(fresh.unsubscribe_token, `https://example.com/${i}`);
  const w = await claim();
  check("a form can't be used to flood somebody", w.messages.length === 5 && w.messages.every((m) => m.kind === "welcome" && m.button_label === "Get it"), `${w?.messages.length}`);
  await sent(w.messages);
  must(await admin.rpc("email_welcome", { p_token: fresh.unsubscribe_token, p_subject: "x", p_body: "x", p_button_label: "", p_button_url: "" }));
  must(await admin.from("fan_contacts").delete().eq("id", fresh.id));
  check("removing a fan stops what's waiting for them", (await claim()) === null);
  // Uploading a list (0013).
  const upload = (who, rows, agreed = true) => who.client.rpc("fan_import", { p_rows: rows, p_agreed: agreed });
  const up = (name, more = {}) => ({ email: `${name}-${run}@example.com`, ...more });
  check("uploading needs the artist to say they agreed", (await upload(a, [up("up1")], false)).error?.message === "not agreed");
  check("visitors can't upload", !!(await upload({ client: anon }, [up("up1")])).error);
  const one = await upload(a, [up("up1", { name: "Sam", city: "Perth" }), { email: ` UP1-${run}@Example.com` }, { email: "nope" }, up("up2"), { email: leaver.email }, { email: fans[41].email, name: "New" }]);
  check("adds new people once, and says who was there or had left", JSON.stringify(one.data) === JSON.stringify({ left: 1, added: 2, already: 1 }), JSON.stringify(one.data ?? one.error));
  const got = must(await a.client.from("fan_contacts").select("name, city, source, consent_text").eq("email", up("up1").email).single());
  check("and records where the consent came from", got.name === "Sam" && got.source === "import" && /^Uploaded by the artist on \d/.test(got.consent_text), JSON.stringify(got));
  const stay = must(await a.client.from("fan_contacts").select("id, unsubscribed_at").eq("email", leaver.email).single());
  check("someone who unsubscribed stays unsubscribed", !!stay.unsubscribed_at);
  must(await a.client.from("fan_contacts").delete().eq("id", stay.id));
  const back = await upload(a, [{ email: leaver.email }]);
  check("even if they're removed and uploaded again", back.data?.added === 0 && back.data.left === 1, JSON.stringify(back.data ?? back.error));
  check("another artist's list isn't affected", (await upload(b, [{ email: leaver.email }])).data?.added === 1);
  check("the mark left behind isn't readable, and isn't the address", !!(await a.client.from("fan_blocks").select()).error && !JSON.stringify(must(await admin.from("fan_blocks").select().eq("artist_id", a.id))).includes(leaver.email));
  must(await admin.from("fan_contacts").insert({ artist_id: a.id, email: leaver.email, consent_text: "Yes" }));
  check("joining from a page themselves clears it", must(await admin.from("fan_blocks").select().eq("artist_id", a.id)).length === 0);

  // The admin side (0014).
  const all = must(await admin.rpc("email_admin_artists"));
  const row = all.find((x) => x.artist_id === a.id);
  check("the admin list counts what each artist sends", row?.today > 0 && row.month >= row.today && row.complained > 0 && row.bounced > 0, JSON.stringify(row));
  const read = must(await admin.rpc("email_admin_sent", { p_artist: a.id }));
  check("and an admin can read every email", read.length > 0 && read.every((x) => x.subject && x.body) && !JSON.stringify(read).includes("@example.com"), JSON.stringify(read[0]));
  check("artists can't see the admin list", !!(await a.client.rpc("email_admin_artists")).error && !!(await a.client.rpc("email_admin_sent", { p_artist: b.id })).error);
  check("or who's an admin, or make themselves one", !!(await a.client.from("app_admins").select()).error && !!(await a.client.from("app_admins").insert({ user_id: a.id })).error);
  const left = must(await admin.from("email_feedback").insert({ artist_id: a.id, body: "Nice one" }).select("id").single());
  check("an artist reads their own notes and nobody else's", must(await a.client.from("email_feedback").select("body")).length === 1 && must(await b.client.from("email_feedback").select("body")).length === 0);
  await b.client.rpc("read_email_feedback", { p_id: left.id });
  const unread = must(await admin.from("email_feedback").select("read_at").eq("id", left.id).single()).read_at === null;
  await a.client.rpc("read_email_feedback", { p_id: left.id });
  check("only they can mark one as read", unread && !!must(await admin.from("email_feedback").select("read_at").eq("id", left.id).single()).read_at);
  check("and can't write or change them", !!(await a.client.from("email_feedback").insert({ artist_id: a.id, body: "x" })).error && !!(await a.client.from("email_feedback").update({ body: "x" }).eq("id", left.id)).error);

  check("artists can't call it themselves", !!(await a.client.rpc("email_welcome", { p_token: fans[0].unsubscribe_token, p_subject: "x", p_body: "x", p_button_label: "", p_button_url: "" })).error);
} finally {
  await admin.auth.admin.deleteUser(a.id);
  await admin.auth.admin.deleteUser(b.id);
}
check("deleting an artist takes their emails too", must(await admin.from("email_messages").select("id").in("artist_id", [a.id, b.id])).length === 0);

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
