// "I make music too", start to finish (migration 0023): the real builder, the
// LOCAL Supabase, and a pretend Notion and Telegram in here. Makes a throwaway
// artist, then deletes them. Run the builder first with:
//   NOTION_TOKEN=test NOTION_API_URL=http://127.0.0.1:3600 TELEGRAM_API_URL=http://127.0.0.1:3601
//   NOTION_PROSPECTS=00000000-0000-4000-8000-00000000f00d:00000000-0000-4000-8000-0000000000db
// then: npm run test:music (BUILDER_URL if it isn't on http://localhost:3000)
import { createClient } from "@supabase/supabase-js";
import { randomUUID } from "node:crypto";
import { createServer } from "node:http";

const URL_ = process.env.NEXT_PUBLIC_SUPABASE_URL;
const ANON = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const SERVICE = process.env.SUPABASE_SERVICE_ROLE_KEY;
const BUILDER = process.env.BUILDER_URL ?? "http://localhost:3000";
if (!URL_ || !ANON || !SERVICE) throw new Error("Missing env: run with --env-file=.env.local");
if (![URL_, BUILDER].every((u) => /^http:\/\/(127\.0\.0\.1|localhost)[:/]/.test(u))) throw new Error("Refusing to run against anything but this computer");

const ME = "00000000-0000-4000-8000-00000000f00d";
const opts = { auth: { persistSession: false, autoRefreshToken: false } };
const admin = createClient(URL_, SERVICE, opts);
const me = createClient(URL_, ANON, opts);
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
const until = async (test) => {
  for (let i = 0; i < 60; i++) {
    if (await test()) return true;
    await new Promise((r) => setTimeout(r, 250));
  }
  return false;
};

const rows = [];
const notes = [];
let refuse = false;
const read = async (req) => {
  let body = "";
  for await (const c of req) body += c;
  return JSON.parse(body || "{}");
};
const send = (res, status, json) => res.writeHead(status, { "content-type": "application/json" }).end(JSON.stringify(json));
const notion = createServer(async (req, res) => {
  const body = await read(req);
  if (refuse) return send(res, 401, { code: "unauthorized" });
  if (req.url.endsWith("/query")) return send(res, 200, { results: rows.filter((r) => r.Email.rich_text[0].text.content === body.filter.rich_text.equals).map((r) => ({ id: r.id })) });
  if (req.method === "PATCH") return notes.push({ page: req.url.split("/")[3], text: body.children[0].paragraph.rich_text[0].text.content }), send(res, 200, {});
  rows.push({ id: `page${rows.length}`, ...body.properties });
  send(res, 200, {});
});
const texts = [];
const telegram = createServer(async (req, res) => {
  texts.push((await read(req)).text);
  send(res, 200, { ok: true, result: {} });
});
await Promise.all([[notion, 3600], [telegram, 3601]].map(([s, port]) => new Promise((ok, no) => s.once("error", no).listen(port, "127.0.0.1", ok))));

const run = Date.now().toString(36);
const password = `test-${randomUUID()}`;
const email = `music-${run}@funnel.test`;
await admin.auth.admin.deleteUser(ME); // left by a run that was stopped
must(await admin.auth.admin.createUser({ id: ME, email, password, email_confirm: true }));
try {
  must(await me.auth.signInWithPassword({ email, password }));
  must(await admin.from("phone_alerts").insert({ artist_id: ME, chat_id: 9_000_000_077, connected_at: new Date().toISOString() }));
  const make = async (name, askMusic) => {
    const slug = `music-${name}-${run}`;
    const step = randomUUID();
    const { id } = must(await me.from("funnels").insert({ name, slug }).select("id").single());
    const blocks = [{ id: "form1", type: "form", props: { askName: true, askMusic, askPhone: true, ...(askMusic ? { phoneCountry: true } : {}), welcome: false }, style: {} }];
    must(await me.rpc("save_funnel_draft", { p_funnel_id: id, p_doc: { name, slug, theme: {}, steps: [{ id: step, name: "Page", slug: "page", type: "page", blocks, settings: {} }] } }));
    must(await me.rpc("publish_funnel", { p_funnel_id: id }));
    return { id, slug, step };
  };
  const on = await make("circle", true);
  const off = await make("plain", false);
  const join = async (f, who, more = {}) => {
    const res = await fetch(`${BUILDER}/api/join`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ funnel: f.id, slug: f.slug, stepId: f.step, formId: "form1", email: `${who}-${run}@fan.test`, name: who, ...more }) });
    if (!res.ok) throw new Error(`join: ${res.status} ${await res.text()}`);
  };
  const fan = async (who) => must(await me.from("fan_contacts").select("makes_music_at, music_from, notion_at").eq("email", `${who}-${run}@fan.test`).single());

  await join(on, "amy", { music: true, from: "dm / <b>Launch!" });
  check("a fan who ticks it goes to Notion", await until(() => rows.length === 1));
  check("with where they came from", /on circle, .*Came from: DM \/ b launch\./.test(rows[0]?.Notes.rich_text[0].text.content), rows[0]?.Notes.rich_text[0].text.content);
  check("they're marked on the Fans list", !!(await fan("amy")).makes_music_at && (await until(async () => !!(await fan("amy")).notion_at)));
  check("the phone alert says so", await until(() => texts.some((t) => t.startsWith("New fan") && t.includes("amy") && t.includes("Makes music too 🎤"))), texts.join("|"));

  await join(on, "bob");
  check("a fan who leaves it empty is just a fan", !(await fan("bob")).makes_music_at && (await until(() => texts.some((t) => t.includes("bob") && !t.includes("music")))), texts.join("|"));
  await join(off, "cat", { music: true });
  check("a form without the box can't mark anyone", !(await fan("cat")).makes_music_at);
  await until(() => texts.some((t) => t.includes("cat"))); // fans who join together share a message

  await join(on, "bob", { music: true });
  check("an old fan who ticks it goes to Notion too", await until(() => rows.length === 2));
  check("and their alert doesn't call them new", await until(() => texts.some((t) => t.startsWith("A fan of yours makes music too") && t.includes("bob"))), texts.join("|"));
  await join(on, "bob");
  check("leaving it empty later doesn't unmark them", !!(await fan("bob")).makes_music_at);

  const joins = must(await me.from("funnel_joins").select("funnel_id, makes_music"));
  check("Stats: counted on the funnel they ticked it on", joins.filter((j) => j.funnel_id === on.id && j.makes_music).length === 2 && !joins.some((j) => j.funnel_id === off.id && j.makes_music));

  // ---------- mobiles with a country (0024) ----------
  const phoneOf = async (who) => Object.values(must(await me.from("fan_contacts").select("phone, country").eq("email", `${who}-${run}@fan.test`).single())).join(" ");
  for (const [who, phone, country, want] of [
    ["au", "0400 123 456", "AU", "+61400123456 AU"],
    ["us", "(415) 555-2671", "US", "+14155552671 US"],
    ["mx", "+52 1 55 1234 5678", "AU", "+525512345678 AU"],
    ["th", "081 234 5678", "TH", "+66812345678 TH"],
    ["mx2", "55 1234 5678", "MX", "+525512345678 MX"],
    ["code", "+66 81 234 5678", "", "+66812345678 TH"],
    ["none", "", "AU", " AU"],
  ]) {
    await join(on, who, { phone, country });
    check(`mobile saved in full: ${who}`, (await phoneOf(who)) === want, await phoneOf(who));
  }
  check("a number that isn't from that country is refused by the server", await join(on, "bad", { phone: "0400 123 456", country: "US" }).then(() => false, (e) => /400/.test(e.message)));
  await join(off, "au", { phone: "0411 222 333" });
  check("a form without the drop-down saves numbers as it always has", (await phoneOf("au")) === "0411222333 AU", await phoneOf("au"));

  rows.push({ id: "mine", Email: { rich_text: [{ text: { content: `dan-${run}@fan.test` } }] } });
  await join(on, "dan", { music: true });
  check("someone already in Notion isn't added twice, and gets a note", (await until(() => notes.length === 1)) && notes[0].page === "mine" && rows.length === 3);

  refuse = true;
  await join(on, "eve", { music: true });
  await until(async () => must(await admin.from("fan_contacts").select("notion_wait").eq("email", `eve-${run}@fan.test`).single()).notion_wait);
  check("when Notion says no, the fan still joins and stays marked", !!(await fan("eve")).makes_music_at && !(await fan("eve")).notion_at);
  refuse = false;
  must(await admin.from("fan_contacts").update({ notion_wait: null }).eq("email", `eve-${run}@fan.test`));
  await Promise.all([1, 2, 3].map(() => fetch(`${BUILDER}/api/email/run`, { method: "POST" })));
  check("the timer sends them later, once, even when it runs three times at once", rows.filter((r) => r.Email.rich_text[0].text.content.startsWith("eve")).length === 1);
} finally {
  await admin.auth.admin.deleteUser(ME);
  notion.close();
  telegram.close();
}
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
