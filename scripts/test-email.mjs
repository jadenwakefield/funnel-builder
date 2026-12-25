// The email queue against the LOCAL Supabase (npx supabase start): who gets an
// email, that nobody gets it twice, and that one artist's bad list stops only
// them. Then email sequences (0015): who gets which email and when, with the
// dates moved instead of waited for. Makes throwaway artists, then deletes them. Sends nothing: it plays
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
const c = await makeArtist("c");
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
  const still = must(await admin.from("fan_contacts").select("email").eq("artist_id", a.id).eq("email_status", "ok").is("unsubscribed_at", null).limit(1).single());
  const one = await upload(a, [up("up1", { name: "Sam", city: "Perth" }), { email: ` UP1-${run}@Example.com` }, { email: "nope" }, up("up2"), { email: leaver.email }, { email: still.email, name: "New" }]);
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

  // ---------- sequences (0015) ----------
  const words = (tag, wait, more = {}) => ({ id: randomUUID(), wait, subject: tag, body: `Hi {name}, ${tag}`, button_label: "", button_url: "", song_title: "", song_cover: "", song_url: "", ...more });
  const funnel = async (who, tag) => must(await who.client.from("funnels").insert({ name: `Funnel ${tag}`, slug: `mail-${tag}-${run}` }).select("id").single()).id;
  const version = async (f) => (await admin.from("email_sequences").select("version").eq("funnel_id", f).maybeSingle()).data?.version ?? 0;
  const save = async (who, f, emails) => who.client.rpc("email_sequence_save", { p_funnel_id: f, p_emails: emails, p_version: await version(f) });
  const on = async (who, f) => who.client.rpc("email_sequence_on", { p_funnel_id: f, p_version: await version(f) });
  const live = async (who, f, emails) => {
    must(await save(who, f, emails));
    must(await on(who, f));
  };
  const join = async (f, who, gift = "") => must(await admin.rpc("email_sequence_join", { p_funnel_id: f, p_token: who.unsubscribe_token, p_gift: gift }));
  const at = async (f, who) => (await admin.from("email_sequence_fans").select().eq("funnel_id", f).eq("fan_id", who.id).maybeSingle()).data;
  // A day passes for everyone in a sequence: their dates move back instead.
  const pass = async (f, n) => {
    const moved = (t) => t && new Date(new Date(t).getTime() - n * 86_400_000).toISOString();
    for (const x of must(await admin.from("email_sequence_fans").select("fan_id, since, next_at").eq("funnel_id", f))) must(await admin.from("email_sequence_fans").update({ since: moved(x.since), next_at: moved(x.next_at) }).eq("funnel_id", f).eq("fan_id", x.fan_id));
  };
  // Everything due goes out. Returns "email: subject" for each.
  const went = async () => {
    must(await admin.rpc("email_sequence_due"));
    const out = [];
    for (let m = await claim(); m; m = await claim()) {
      await sent(m.messages);
      out.push(...m.messages);
    }
    return out;
  };
  const list = (messages) => messages.map((m) => `${m.to.split(/\d*-/)[0]}:${m.subject}`).sort().join(" ");

  must(await setup(c.client, "Cee"));
  const f = await funnel(c, "one");
  const [e1, e2, e3] = [words("one", 0), words("two", 2, { song_title: "Song", song_cover: "https://x.test/c.jpg", song_url: "https://x.test/song" }), words("three", 3, { button_label: "Merch", button_url: "https://x.test/shop" })];
  const [amy, ben, cat, dan, eve, fay] = await Promise.all(["amy", "ben", "cat", "dan", "eve", "fay"].map(async (t) => (await addFans(c, t, 1))[0]));

  // Off, or not there at all: nothing changes.
  check("sequence: with none, a fan gets the usual welcome", (await join(f, amy)) === "off");
  must(await save(c, f, [e1, e2, e3]));
  check("sequence: a draft sends nothing", (await join(f, amy)) === "off" && (await went()).length === 0);
  check("sequence: other artists can't save, read or turn it on", !!(await save(b, f, [e1])).error && !!(await on(b, f)).error && (await b.client.from("email_sequences").select()).data.length === 0);
  check("sequence: visitors can't either", !!(await save({ client: anon }, f, [e1])).error && !!(await anon.from("email_sequence_fans").select()).error);
  check("sequence: an old tab can't undo newer words", (await c.client.rpc("email_sequence_save", { p_funnel_id: f, p_emails: [], p_version: 0 })).error?.message === "changed elsewhere");
  const none = await funnel(b, "none");
  must(await save(b, none, [words("x", 0, { subject: "" })]));
  check("sequence: an email with no subject can't go live", !!(await on(b, none)).error);
  must(await save(b, none, [e1]));
  must(await on(c, f));
  check("sequence: nor can an email from somebody else's", !!(await on(b, none)).error);
  check("sequence: artists can't change the tables themselves", !!(await c.client.from("email_sequence_steps").update({ subject: "x" }).eq("funnel_id", f)).error && !!(await c.client.from("email_sequences").update({ status: "on" }).eq("funnel_id", f)).error && !!(await c.client.rpc("email_sequence_due")).error && !!(await c.client.rpc("email_sequence_join", { p_funnel_id: f, p_token: amy.unsubscribe_token, p_gift: "" })).error);
  check("sequence: turning it on emails nobody already on the list", (await went()).length === 0);

  // From joining to the last email.
  check("sequence: a new fan starts it", (await join(f, amy, "https://x.test/gift.zip")) === "started");
  let got1 = await went();
  check("sequence: the first email goes straight away, with their download", list(got1) === "amy:one" && got1[0].kind === "welcome" && got1[0].gift_url === "https://x.test/gift.zip", list(got1));
  check("sequence: joining again doesn't start it again", (await join(f, amy)) === "again" && (await went()).length === 0);
  await pass(f, 1);
  check("sequence: the second waits its two days", (await went()).length === 0);
  await pass(f, 1.01);
  got1 = await went();
  check("sequence: then it goes, with its song and not the download", list(got1) === "amy:two" && got1[0].kind === "sequence" && got1[0].song_url === "https://x.test/song" && got1[0].gift_url === "", list(got1));
  await pass(f, 3.01);
  got1 = await went();
  check("sequence: and the last, with its button", list(got1) === "amy:three" && got1[0].button_url === "https://x.test/shop", list(got1));
  await pass(f, 30);
  check("sequence: then they're finished, even if they join again", !!(await at(f, amy)).finished_at && (await join(f, amy)) === "again" && (await went()).length === 0);

  // Leaving part-way.
  await join(f, ben);
  await join(f, cat);
  await join(f, dan);
  await went();
  must(await admin.rpc("fan_unsubscribe", { p_token: ben.unsubscribe_token, p_confirm: true }));
  const catMsg = must(await admin.from("email_messages").select("id").eq("fan_id", cat.id).single());
  await report(catMsg.id, "bounced");
  await pass(f, 2.01);
  check("sequence: unsubscribing or a dead address stops it", list(await went()) === "dan:two" && !!(await at(f, ben)).left_at && !!(await at(f, cat)).left_at);
  const nums = must(await c.client.rpc("email_sequence_stats", { p_funnel_id: f }));
  check("sequence: the numbers say who left after which email", nums.part_way === 1 && nums.finished === 1 && nums.left === 2 && nums.steps[e1.id].sent === 4 && nums.steps[e1.id].left === 1 && nums.steps[e2.id].sent === 2, JSON.stringify(nums));
  check("sequence: other artists can't see them", must(await b.client.rpc("email_sequence_stats", { p_funnel_id: f })).part_way === 0);
  must(await admin.from("fan_contacts").update({ unsubscribed_at: null }).eq("id", ben.id));
  check("sequence: a fan who comes back carries on, after the usual wait", (await join(f, ben)) === "again" && (await went()).length === 0);
  await pass(f, 2.01);
  check("sequence: with the next one, not the first", list(await went()) === "ben:two");

  // Changes part-way. dan and ben have had one and two; eve has had one.
  await pass(f, -10); // plenty of time before anyone's next one
  await join(f, eve);
  await went();
  const eNew = words("new", 1);
  await live(c, f, [e1, eNew, { ...e2, subject: "two, better" }, e3]);
  await pass(f, 20);
  check("sequence: an added email reaches fans who are part-way", list(await went()) === "ben:new dan:new eve:new");
  await pass(f, 20);
  check("sequence: changed words go to fans who haven't had it, and nobody gets it twice", list(await went()) === "ben:three dan:three eve:two, better");
  await live(c, f, [eNew, e1, e2]);
  await pass(f, 20);
  check("sequence: moving and deleting never repeats one or restarts anybody", (await went()).length === 0 && !!(await at(f, eve)).finished_at);
  await live(c, f, [e1, e2, words("extra", 1)]);
  await pass(f, 20);
  check("sequence: fans who've finished don't get ones added later", (await went()).length === 0);

  // Pausing.
  const g = await funnel(c, "two");
  const [g1, g2, g3] = [words("g1", 0), words("g2", 4), words("g3", 4)];
  await live(c, g, [g1, g2, g3]);
  check("sequence: a fan can be in two funnels' sequences", (await join(g, amy)) === "started" && list(await went()) === "amy:g1");
  await pass(g, 3);
  check("sequence: other artists can't pause it", must(await b.client.rpc("email_sequence_pause", { p_funnel_id: g })) === false && must(await c.client.rpc("email_sequence_pause", { p_funnel_id: g })) === true);
  check("sequence: while it's paused, a new fan gets the usual welcome", (await join(g, dan)) === "off");
  const later = async (days_) => {
    await pass(g, days_);
    must(await admin.from("email_sequences").update({ paused_at: ago(days_ * 1440) }).eq("funnel_id", g).eq("status", "paused"));
  };
  await later(30);
  check("sequence: and nothing goes", (await went()).length === 0);
  must(await on(c, g));
  check("sequence: a restart sends no pile of late emails", (await went()).length === 0);
  await pass(g, 0.9);
  check("sequence: fans have as long left to wait as before", (await went()).length === 0);
  await pass(g, 0.2);
  check("sequence: then they carry on", list(await went()) === "amy:g2");

  // The whole artist paused.
  await pass(g, 3);
  must(await admin.from("email_accounts").update({ paused_at: ago(0), paused_by: "admin" }).eq("artist_id", c.id));
  check("sequence: pausing an artist holds it, and they can't turn it on", (await join(g, fay)) === "started" && (await went()).length === 0 && (await on(c, g)).error?.message === "sending paused");
  await pass(g, 10);
  must(await admin.from("email_accounts").update({ paused_at: ago(10 * 1440) }).eq("artist_id", c.id));
  must(await admin.from("email_accounts").update({ paused_at: null, paused_by: null, resumed_at: new Date().toISOString() }).eq("artist_id", c.id));
  check("sequence: a restart starts who joined meanwhile, and rushes nobody", list(await went()) === "fay:g1");
  await pass(g, 1.01);
  check("sequence: and everyone else carries on", list(await went()) === "amy:g3");

  // Held back by a daily limit: never two at once.
  await pass(g, 3);
  must(await admin.rpc("email_sequence_due"));
  let held = await claim();
  check("sequence: fay's second is on its way", list(held?.messages ?? []) === "fay:g2", list(held?.messages ?? []));
  must(await admin.rpc("email_release", { p_ids: held.messages.map((m) => m.id), p_wait_seconds: 1800 }));
  await pass(g, 9);
  must(await admin.rpc("email_sequence_due"));
  must(await save(c, g, [g1, { ...g2, subject: "g2 fixed" }, g3]));
  must(await on(c, g));
  held = await claim();
  check("sequence: one held back goes alone, with the words as they are now", list(held?.messages ?? []) === "fay:g2 fixed", list(held?.messages ?? []));
  await sent(held.messages);
  check("sequence: and the next wait starts from when it really went", (await went()).length === 0 && new Date((await at(g, fay)).next_at) > new Date(Date.now() + 3.9 * 86_400_000));

  // Adding people already on the list.
  const canAdd = async (who, id) => must(await who.client.rpc("email_sequence_can_add", { p_funnel_id: g })).find((x) => x.step_id === id);
  const add = (who, id, here = false) => who.client.rpc("email_sequence_add", { p_funnel_id: g, p_step: id, p_here: here, p_gift: "" });
  const count = await canAdd(c, g2.id);
  check("sequence: other artists can't add fans", !!(await add(b, g2.id)).error);
  const added = await add(c, g2.id);
  check("sequence: the artist can add people already on the list, and the number shown is right", added.data === count.everyone && added.data === 3 && count.here === 0, `${added.data} ${JSON.stringify(count)} ${added.error?.message}`);
  check("sequence: they start at the email picked, straight away", list(await went()) === "ben:g2 fixed dan:g2 fixed eve:g2 fixed");
  check("sequence: nobody can be added twice", (await add(c, g2.id)).data === 0);
  const g4 = words("g4", 1);
  await live(c, g, [g1, { ...g2, subject: "g2 fixed" }, g3, g4]);
  check("sequence: people who finished can be given a new one", (await canAdd(c, g4.id)).everyone === 1 && (await add(c, g4.id)).data === 1 && list(await went()) === "amy:g4");
  await addFans(c, "big", 620);
  must(await add(c, g1.id));
  const wave = (await went()).length;
  check("sequence: a long list starts in steps", wave === 100, `${wave}`);

  // Welcome floods, and the admin side.
  const h = await funnel(c, "three");
  await live(c, h, [words("h1", 0)]);
  const [zed] = await addFans(c, "zed", 1);
  for (let i = 0; i < 5; i++) must(await admin.rpc("email_welcome", { p_token: zed.unsubscribe_token, p_subject: `w${i}`, p_body: "x", p_button_label: "", p_button_url: "" }));
  check("sequence: a form can't be used to flood somebody", (await join(h, zed)) === "limit");
  await went();
  const seqs = must(await admin.rpc("email_admin_sequences", { p_artist: c.id }));
  check("sequence: an admin can read them", seqs.length === 3 && seqs.every((x) => x.status === "on" && x.emails.every((e) => e.subject && e.body)) && !!(await c.client.rpc("email_admin_sequences", { p_artist: c.id })).error);
  const inList = must(await admin.rpc("email_admin_sent", { p_artist: c.id }));
  check("sequence: and what was sent, version by version", inList.some((x) => x.kind === "sequence" && x.subject === "two" && x.funnel_name === "Funnel one") && inList.some((x) => x.subject === "two, better"));
  const totals = must(await c.client.rpc("email_stats"));
  check("sequence: later emails aren't counted as welcomes", totals.length === 1 && totals[0].email_id === null && totals[0].sent === inList.filter((x) => x.kind === "welcome").reduce((t, x) => t + x.sent, 0), JSON.stringify(totals));
  must(await c.client.from("funnels").delete().eq("id", g));
  check("sequence: deleting the funnel ends it, and keeps the record of what was sent", (await went()).length === 0 && must(await admin.from("email_messages").select("id").eq("artist_id", c.id).eq("kind", "sequence").is("step_id", null)).length > 0);
} finally {
  await admin.auth.admin.deleteUser(c.id);
  await admin.auth.admin.deleteUser(a.id);
  await admin.auth.admin.deleteUser(b.id);
}
check("deleting an artist takes their emails too", must(await admin.from("email_messages").select("id").in("artist_id", [a.id, b.id, c.id])).length === 0);

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
