// Inbox checks against the LOCAL Supabase (migration 0019): each artist's own
// address, who can read what, and that a reply can't be lost, doubled or faked.
// Makes throwaway artists and fans, then deletes them. Sends nothing.
// Run: npm run test:inbox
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
  const email = `inbox-${tag}-${run}@funnel.test`;
  const { user } = must(await admin.auth.admin.createUser({ email, password, email_confirm: true }));
  const client = createClient(URL, ANON, opts);
  must(await client.auth.signInWithPassword({ email, password }));
  return { id: user.id, client, email };
}
const setup = (x, name) => x.client.rpc("save_email_account", { p_from_name: name, p_reply_to: x.email, p_address: "" });
const nameOf = async (x) => must(await x.client.from("inbox_names").select("name").eq("current", true)).map((r) => r.name).join();
const pick = async (x, name) => must(await x.client.rpc("set_inbox_name", { p_name: name }));
const write = async (to, from, more = {}) =>
  must(await admin.rpc("inbox_receive", { p_name: to, p_provider: randomUUID(), p_message_id: "<m@x>", p_from: from, p_from_name: "Sam", p_subject: "Re: Hi", p_body: "Hello  there", p_snippet: more.p_body ?? "Hello  there", p_files: [], p_verified: true, ...more }));
const threads = async (x) => must(await x.client.from("inbox_threads").select("*").order("last_at", { ascending: false }));
const messages = async (x) => must(await x.client.from("inbox_messages").select("*").order("created_at"));

const [a, b] = await Promise.all([makeArtist("a"), makeArtist("b")]);
try {
  // ---------- addresses ----------
  const nm = `Béa ${run}`;
  must(await setup(a, nm));
  must(await setup(b, nm));
  check("an address is made from the artist's name", (await nameOf(a)) === `bea${run}`, await nameOf(a));
  check("two artists with one name get different ones", (await nameOf(b)) === `bea${run}2`, await nameOf(b));
  must(await setup(a, "New Name"));
  check("a new artist name leaves the address alone", (await nameOf(a)) === `bea${run}`);
  check("nobody can take someone else's", (await pick(b, ` BEA${run} `)) === "taken" && (await nameOf(b)) === `bea${run}2`);
  check("or one that looks like the builder", (await pick(b, "support")) === "taken" && (await pick(b, "postmaster")) === "taken");
  check("or a broken one", (await Promise.all(["x", ".a", "a b", "a@b", "a..b", "", "é".repeat(3)].map((n) => pick(b, n)))).every((r) => r === "bad"));
  check("they can pick their own", (await pick(a, `a.${run}`)) === "saved" && (await nameOf(a)) === `a.${run}`);
  check("the old one still reaches them", (await write(`bea${run}`, `old@${run}.test`))?.artist === a.id);
  check("and nobody else can take it", (await pick(b, `bea${run}`)) === "taken");
  check("they can go back to it", (await pick(a, `bea${run}`)) === "saved" && (await nameOf(a)) === `bea${run}`);
  for (let i = 0; i < 12; i++) await pick(b, `b${i}-${run}`);
  check("ten addresses at most", must(await b.client.from("inbox_names").select("name")).length === 10 && (await pick(b, `b99-${run}`)) === "too_many");
  const to = await nameOf(a);

  // ---------- who can do what ----------
  const other = await write(await nameOf(b), "secret@fan.test");
  check("an artist sees only their own", (await threads(a)).every((t) => t.artist_id === a.id) && (await threads(b)).length === 1 && (await messages(a)).every((m) => m.artist_id === a.id));
  await a.client.from("inbox_threads").delete().eq("id", other.thread);
  await a.client.from("inbox_threads").update({ unread: false }).eq("id", other.thread);
  check("and can't touch anyone else's", (await threads(b))[0]?.unread === true);
  check("they can't write into the tables", (await Promise.all([
    a.client.from("inbox_threads").insert({ artist_id: a.id, email: "x@y.zz" }),
    a.client.from("inbox_threads").update({ email: "x@y.zz" }).eq("artist_id", a.id),
    a.client.from("inbox_messages").insert({ artist_id: a.id, thread_id: other.thread, direction: "in", status: "received" }),
    a.client.from("inbox_messages").update({ body: "x" }).eq("artist_id", a.id),
    a.client.from("inbox_names").insert({ name: `z${run}`, artist_id: a.id }),
    a.client.from("inbox_names").delete().eq("artist_id", b.id),
  ])).every((r) => r.error));
  for (const [who, client] of [["signed-out visitors", anon], ["artists", a.client]]) {
    const tries = await Promise.all([
      client.rpc("inbox_receive", { p_name: to, p_provider: "x", p_message_id: null, p_from: "x@y.zz", p_from_name: null, p_subject: "", p_body: "", p_snippet: "", p_files: [], p_verified: true }),
      client.rpc("inbox_answered", { p_id: randomUUID(), p_ok: true }),
      client.rpc("inbox_senders", { p_messages: [] }),
      client.rpc("inbox_name_give", { p_artist: b.id, p_from_name: "x" }),
    ]);
    check(`${who} can't fake a reply`, tries.every((t) => t.error));
  }
  check("signed-out visitors see nothing", (await Promise.all(["inbox_names", "inbox_threads", "inbox_messages"].map((t) => anon.from(t).select("*")))).every((r) => r.error) && !!(await anon.rpc("set_inbox_name", { p_name: "x" })).error && !!(await anon.rpc("inbox_answer", { p_id: randomUUID(), p_thread: other.thread, p_body: "x" })).error);

  // ---------- replies ----------
  const sam = `sam@${run}.test`;
  const provider = randomUUID();
  const first = await write(to, sam.toUpperCase(), { p_provider: provider });
  check("a reply lands, and is worth an alert", first?.tell === true);
  check("the same one again is ignored", (await write(to, sam, { p_provider: provider })) === null);
  const second = await write(to, sam, { p_from_name: null, p_body: "Me again" });
  check("the next joins it, with no second alert", second?.thread === first.thread && second.tell === false);
  const t = (await threads(a)).find((x) => x.id === first.thread);
  check("the list shows the newest words, and keeps the name", t.snippet === "Me again" && t.name === "Sam" && t.unread && t.email === sam, JSON.stringify(t));
  must(await a.client.from("inbox_threads").update({ unread: false }).eq("id", t.id));
  check("read, then a new one: that's an alert again", (await write(to, sam)).tell === true);
  check("an address nobody has goes nowhere", (await write(`nobody-${run}`, sam)) === null);
  const same = randomUUID();
  const together = await Promise.all(Array.from({ length: 6 }, () => write(to, `rush@${run}.test`, { p_provider: same })));
  check("six copies at once make one", together.filter(Boolean).length === 1);
  const flood = await Promise.all(Array.from({ length: 34 }, () => write(to, `flood@${run}.test`)));
  check("one person can't flood it: 30 an hour", flood.filter(Boolean).length === 30, String(flood.filter(Boolean).length));

  // ---------- answers ----------
  const id = randomUUID();
  const ans = (x, p_id, thread = t.id, p_body = "Thanks Sam") => x.client.rpc("inbox_answer", { p_id, p_thread: thread, p_body });
  const go = must(await ans(a, id));
  check("an answer goes to them, from the artist's address", go.to === sam && go.name === to && go.message_id === "<m@x>" && go.from_name === "New Name", JSON.stringify(go));
  check("nobody can answer someone else's", (await ans(b, randomUUID())).error?.code === "P0002" && (await ans(b, id, other.thread)).error?.code === "P0002");
  check("an empty one doesn't go", !!(await ans(a, randomUUID(), t.id, "  ")).error);
  must(await admin.rpc("inbox_answered", { p_id: id, p_ok: true }));
  check("once sent, pressing Send again does nothing", must(await ans(a, id)).done === true && (await messages(a)).filter((m) => m.id === id && m.status === "sent").length === 1);
  check("the list says it was you", (await threads(a)).find((x) => x.id === t.id).snippet === "You: Thanks Sam");
  const lost = randomUUID();
  must(await ans(a, lost));
  must(await admin.rpc("inbox_answered", { p_id: lost, p_ok: false }));
  check("one that didn't go isn't shown as sent", !(await messages(a)).some((m) => m.id === lost));
  must(await admin.from("email_accounts").update({ paused_at: new Date().toISOString() }).eq("artist_id", a.id));
  check("a paused artist can't answer, but still gets replies", (await ans(a, randomUUID())).error?.message === "sending paused" && !!(await write(to, `later@${run}.test`)));

  // ---------- whose address on each email ----------
  const fan = must(await admin.from("fan_contacts").insert({ artist_id: a.id, email: sam, consent_text: "test" }).select("id").single()).id;
  const m = must(await admin.from("email_messages").insert({ artist_id: a.id, fan_id: fan, kind: "welcome", subject: "x", body: "x", status: "sent" }).select("id").single()).id;
  check("each email goes out from its artist's address", must(await admin.rpc("inbox_senders", { p_messages: [m] }))[0]?.name === to);

  // ---------- removing ----------
  must(await admin.from("fan_contacts").delete().eq("id", fan));
  check("removing a fan removes their conversation", !(await threads(a)).some((x) => x.email === sam) && !(await messages(a)).some((x) => x.thread_id === t.id));
  const old = (await threads(a)).find((x) => x.email === `old@${run}.test`);
  must(await a.client.from("inbox_threads").delete().eq("id", old.id));
  check("an artist can delete one, words and all", !(await messages(a)).some((x) => x.thread_id === old.id));
} finally {
  await admin.auth.admin.deleteUser(a.id);
  await admin.auth.admin.deleteUser(b.id);
}
check("deleting an artist takes their inbox too", (await Promise.all(["inbox_names", "inbox_threads", "inbox_messages"].map((x) => admin.from(x).select("artist_id").in("artist_id", [a.id, b.id])))).every((r) => must(r).length === 0));

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
