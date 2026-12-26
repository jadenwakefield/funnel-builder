import assert from "node:assert/strict";
import { test } from "node:test";
import { answerSubject, askResend, htmlToText, inboxConfig, isInboxName, readEmail, readReceived, splitQuote, type Incoming } from "../mail/inbox.ts";
import { renderAnswer, renderMail } from "../mail/render.ts";
import { seenAs } from "../mail/seen.ts";
import { sendBatch } from "../mail/transport.ts";
import { alertMessage, replyText } from "../alerts/telegram.ts";

const D = "mail.example.com";
const report = (data: object, type = "email.received") => ({ type, data: { email_id: "abc-1", ...data } });
const email = (more: object = {}) => ({ id: "abc-1", from: "sam@fan.test", subject: "Re: Hi", text: "Love it", headers: { from: "Sam Lee <sam@fan.test>" }, message_id: "<1@fan.test>", authentication: { spf: "pass", dkim: "pass", dmarc: "pass" }, ...more });
const read = (more: object = {}) => readEmail(email(more), D) as Incoming;

test("the inbox is off until its key is set, and never real on this computer", () => {
  const live = { NEXT_PUBLIC_SUPABASE_URL: "https://x.supabase.co", RESEND_WEBHOOK_SECRET: "whsec_x", EMAIL_FROM: `fans@${D}` };
  assert.equal(inboxConfig(live), null);
  assert.deepEqual(inboxConfig({ ...live, RESEND_RECEIVE_KEY: "re_1" }), { key: "re_1", api: "https://api.resend.com", domain: D, secret: "whsec_x" });
  assert.equal(inboxConfig({ ...live, RESEND_RECEIVE_KEY: "re_1", RESEND_WEBHOOK_SECRET: "" }), null);
  assert.equal(inboxConfig({ ...live, RESEND_RECEIVE_KEY: "re_1", RESEND_RECEIVE_URL: "http://127.0.0.1:3400" })?.api, "https://api.resend.com");
  const here = { NEXT_PUBLIC_SUPABASE_URL: "http://127.0.0.1:54321", RESEND_RECEIVE_KEY: "re_1", RESEND_WEBHOOK_SECRET: "whsec_x", EMAIL_FROM: `fans@${D}` };
  assert.equal(inboxConfig(here), null);
  assert.equal(inboxConfig({ ...here, RESEND_RECEIVE_URL: "https://api.resend.com" }), null);
  assert.equal(inboxConfig({ ...here, RESEND_RECEIVE_URL: "http://127.0.0.1:3400" })?.key, "test");
});

test("it finds which artist an email is for", () => {
  assert.deepEqual(readReceived(report({ to: [`Jaden <Jaden@${D}>`] }), D), { id: "abc-1", names: ["jaden"] });
  assert.deepEqual(readReceived(report({ to: ["x@else.com"], cc: [`a.b@${D}`], bcc: [`a.b+tag@${D}`], received_for: [`c-d@${D}`] }), D)?.names, ["a.b", "c-d"]);
  assert.deepEqual(readReceived(report({ to: [`jaden@evil-${D}`, `jaden@${D}.evil.com`, `../x@${D}`] }), D)?.names, []);
  assert.equal(readReceived(report({ to: [`jaden@${D}`] }, "email.delivered"), D), null);
  assert.equal(readReceived({ type: "email.received", data: { email_id: "../../domains", to: [] } }, D), null);
  assert.equal(readReceived(null, D), null);
});

test("addresses are plain and short", () => {
  for (const ok of ["jaden", "jaden.wakefield", "a-b", "dj2"]) assert.ok(isInboxName(ok), ok);
  for (const no of ["j", ".jaden", "jaden.", "a..b", "Jaden", "a b", "a@b", "é1", "x".repeat(41), ""]) assert.ok(!isInboxName(no), no);
});

test("who wrote and what they said", () => {
  assert.deepEqual(read(), { from: "sam@fan.test", name: "Sam Lee", subject: "Re: Hi", body: "Love it", messageId: "<1@fan.test>", verified: true, files: [] });
  assert.equal(read({ headers: { From: '"Lee, Sam" <sam@fan.test>' } }).name, "Lee, Sam");
  assert.equal(read({ headers: {} }).name, null);
  assert.equal(read({ headers: { from: "sam@fan.test" } }).name, null);
  assert.equal(read({ headers: { from: "jaden@real.com <sam@fan.test>" } }).name, null, "a name can't pass as another address");
  assert.equal(read({ headers: { from: "Sam\u202e\nEvil <sam@fan.test>" } }).name, "Sam Evil");
  assert.equal(read({ text: null, html: "<p>Hi <b>there</b></p><p>Bye</p>" }).body, "Hi there\nBye");
  assert.equal(read({ text: "a\u0000b\r\nc" }).body, "ab\nc");
  assert.equal(read({ text: "x".repeat(60_000) }).body.length, 50_000);
  assert.ok(read({ text: "x".repeat(49_999) + "😀" }).body.isWellFormed());
  assert.equal(read({ message_id: "<a>\r\nBcc: x@y.z" }).messageId, null);
  assert.equal(readEmail({ ...email(), from: "nonsense" }, D), null);
  assert.equal(readEmail(null, D), null);
});

test("it says when it can't be sure who wrote", () => {
  assert.equal(read({ authentication: { dmarc: "fail", dkim: "pass" } }).verified, false);
  assert.equal(read({ authentication: { dmarc: "gray", dkim: "pass" } }).verified, true);
  assert.equal(read({ authentication: { dmarc: "gray", dkim: "gray", spf: "pass" } }).verified, false);
  assert.equal(read({ authentication: null }).verified, false);
});

test("out-of-office notes, bounces and our own emails are left out", () => {
  for (const headers of [{ "Auto-Submitted": "auto-replied" }, { "X-Autoreply": "yes" }, { Precedence: "bulk" }]) assert.equal(readEmail(email({ headers }), D), "auto");
  assert.equal(readEmail(email({ from: "MAILER-DAEMON@x.com" }), D), "auto");
  assert.equal(readEmail(email({ from: `jaden@${D}` }), D), "auto");
  assert.notEqual(readEmail(email({ headers: { "auto-submitted": "no" } }), D), "auto");
});

test("files keep only what's needed", () => {
  const files = read({ attachments: [{ id: "f-1", filename: "me\n.png", content_type: "image/png", size: 4 }, { id: "../x", filename: "bad" }, { id: "f-2", filename: null }] }).files;
  assert.deepEqual(files, [{ id: "f-1", name: "me .png", type: "image/png" }, { id: "f-2", name: "File", type: "" }]);
});

test("the email they answered is folded away", () => {
  const said = (t: string) => splitQuote(t).said;
  assert.deepEqual(splitQuote("Yes!\n\nOn Sat, 26 Dec 2026 at 9:00 am, Jaden <j@x.com> wrote:\n> Hi Sam"), { said: "Yes!", quoted: "On Sat, 26 Dec 2026 at 9:00 am, Jaden <j@x.com> wrote:\n> Hi Sam" });
  assert.equal(said("Yes!\n\nOn Sat, 26 Dec 2026 at 9:00 am, Jaden Wakefield\n<j@x.com> wrote:\n\n> Hi"), "Yes!");
  assert.equal(said("Yes!\n\n-----Original Message-----\nFrom: J"), "Yes!");
  assert.equal(said("Yes!\n\nFrom: Jaden <j@x.com>\nSent: Saturday\nTo: Sam"), "Yes!");
  assert.equal(said("On tour I wrote: a song"), "On tour I wrote: a song");
  assert.equal(said("> Hi\n\nMy answer"), "> Hi\n\nMy answer");
  assert.equal(said("Hey\n> which song?\nThe first one"), "Hey\n> which song?\nThe first one");
  assert.equal(said("Just this"), "Just this");
});

test("html becomes words", () => {
  assert.equal(htmlToText("<style>p{}</style><p>A &amp; B&nbsp;&#8217;s</p><script>x()</script>one<br>two"), "A & B ’s\none\ntwo");
  assert.equal(htmlToText("&#99999999;&bogus;&#0;"), "&#99999999;&bogus;");
});

test("an answer is just the words, and joins the conversation", async () => {
  assert.equal(answerSubject("Re: Hi"), "Re: Hi");
  assert.equal(answerSubject("Hi"), "Re: Hi");
  assert.equal(answerSubject(""), "Re:");
  const a = renderAnswer("Hi <b>Sam</b>\nSee https://x.com/a.\n\n5*3*2");
  assert.ok(a.html.includes("Hi &lt;b&gt;Sam&lt;/b&gt;<br>See <a href=\"https://x.com/a\">https://x.com/a</a>.") && a.html.includes("5*3*2") && !/unsubscribe/i.test(a.html));
  let sent: { from: string; reply_to: string; headers: Record<string, string> }[] = [];
  const fetchFn = (async (_: string, init: RequestInit) => ((sent = JSON.parse(init.body as string)), Response.json({ data: [{ id: "p" }] }))) as unknown as typeof fetch;
  const base = { to: "sam@fan.test", subject: "Re: Hi", fromName: "Jaden", replyTo: `jaden@${D}`, unsubscribeUrl: null, ...a };
  await sendBatch({ kind: "resend", key: "k", from: `fans@${D}` }, "b", [{ ...base, id: "1", fromEmail: `jaden@${D}`, inReplyTo: "<1@fan.test>" }, { ...base, id: "2" }], fetchFn);
  assert.equal(sent[0].from, `"Jaden" <jaden@${D}>`);
  assert.deepEqual(sent[0].headers, { "In-Reply-To": "<1@fan.test>", References: "<1@fan.test>" });
  assert.equal(sent[0].reply_to, `"Jaden" <jaden@${D}>`);
  assert.equal(sent[1].from, `"Jaden" <fans@${D}>`);
  assert.equal(sent[1].reply_to, `jaden@${D}`);
  assert.equal(sent[1].headers, undefined);
});

test("an artist's own address is the one fans see, and replies still reach the inbox", async () => {
  const inbox = "jadenwakefield@mail.jadenwakefield.com";
  assert.equal(seenAs(inbox), "jaden@jadenwakefield.com");
  for (const other of [`jaden@${D}`, "jadenwakefield2@mail.jadenwakefield.com", "toString", ""]) assert.equal(seenAs(other), other);
  let sent: { from: string; reply_to: string }[] = [];
  const fetchFn = (async (_: string, init: RequestInit) => ((sent = JSON.parse(init.body as string)), Response.json({ data: [{ id: "p" }] }))) as unknown as typeof fetch;
  const mail = renderMail({ subject: "Hi", body: "Hello" }, { fromName: "Jaden", replyTo: inbox }, { name: null, unsubscribeUrl: "https://b.com/u/1" });
  await sendBatch({ kind: "resend", key: "k", from: `fans@${D}` }, "b", [{ ...mail, id: "1", to: "sam@fan.test", fromName: "Jaden", fromEmail: inbox, replyTo: inbox, unsubscribeUrl: null }], fetchFn);
  assert.equal(sent[0].from, '"Jaden" <jaden@jadenwakefield.com>');
  assert.equal(sent[0].reply_to, `"Jaden" <${inbox}>`);
  assert.ok(mail.html.includes("jaden@jadenwakefield.com") && !mail.html.includes(inbox) && !mail.text.includes(inbox));
});

test("the phone says who wrote, never what they said", () => {
  assert.equal(replyText("Sam\nLee", "s@x.com"), "Sam Lee wrote to you 💬");
  assert.equal(replyText(null, "s@x.com"), "s@x.com wrote to you 💬");
  const m = alertMessage(1, "x", "https://b.com", { text: "Read it", path: "/inbox/1" }) as { reply_markup?: { inline_keyboard: unknown } };
  assert.deepEqual(m.reply_markup?.inline_keyboard, [[{ text: "Read it", url: "https://b.com/inbox/1" }]]);
});

test("asking Resend: gone is different from try again", async () => {
  const c = { key: "k", api: "https://api.resend.com", domain: D, secret: "s" };
  const say = (status: number) => (async () => new Response("{}", { status })) as unknown as typeof fetch;
  assert.deepEqual(await askResend(c, "1", say(404)), { ok: false, gone: true, problem: "404" });
  assert.deepEqual(await askResend(c, "1", say(429)), { ok: false, gone: false, problem: "429" });
  assert.deepEqual(await askResend(c, "1", say(200)), { ok: true, body: {} });
});
