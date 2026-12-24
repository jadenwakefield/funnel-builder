import assert from "node:assert/strict";
import test from "node:test";
import { fillName, renderMail, safeName, whatsWrong } from "../mail/render.ts";
import { readReport, sign, verifySignature } from "../mail/signature.ts";
import { WELCOME, WELCOME_PLAIN, welcomeFor } from "../mail/welcome.ts";
import { mailConfig, sendBatch, type MailConfig, type Outgoing } from "../mail/transport.ts";

const sender = { fromName: "Test Artist", replyTo: "artist@x.test", address: "" };
const reader = { name: "Sam", unsubscribeUrl: "https://b.test/u/1" };
const id = "11111111-1111-4111-8111-111111111111";

test("a fan's name goes in, and no name still reads well", () => {
  assert.equal(fillName("Hi {name},", "Sam"), "Hi Sam,");
  assert.equal(fillName("Hi {name},", null), "Hi there,");
  assert.equal(fillName("Thanks, {name}!", ""), "Thanks!");
  assert.equal(fillName("{name}, it's out", null), "It's out");
  assert.equal(fillName("Hey {name}\n\n{name}, new song", null), "Hey there\n\nNew song");
  assert.equal(fillName("Hi {name}", "$& $1"), "Hi there");
});

test("a name can't carry a link or a message to someone else's inbox", () => {
  for (const bad of ["win.example.com", "http://x.test", "Click here to win money now", "<b>Sam</b>", "Sam [x](http://y)", "a".repeat(41)]) assert.equal(safeName(bad), "", bad);
  for (const good of ["Sam", "Mary-Jane", "O'Neil", "José", "J. Smith", "李"]) assert.equal(safeName(good), good);
});

test("the artist's words are escaped, links are real links, and only web links", () => {
  const m = renderMail({ subject: "A\r\nBcc: x", body: "Hi {name} <script>alert(1)</script>\n**Bold** [site](https://x.test/?a=1&b=2) [bad](javascript:alert(1)) https://y.test/a." }, sender, reader);
  assert.equal(m.subject, "A Bcc: x");
  assert.ok(!m.html.includes("<script>"));
  assert.ok(!/href="javascript/i.test(m.html));
  assert.ok(m.html.includes('href="https://x.test/?a=1&amp;b=2"'));
  assert.ok(m.html.includes('href="https://y.test/a"'));
  assert.ok(m.html.includes("<strong>Bold</strong>"));
  assert.ok(m.text.includes("site (https://x.test/?a=1&b=2)"));
});

test("every email says who it's from, how to reach them and how to leave", () => {
  const m = renderMail({ subject: "S", body: "B", buttonLabel: "Get it", buttonUrl: "https://x.test/song.zip" }, { ...sender, address: "1 Road, Town" }, reader);
  for (const part of [m.html, m.text]) for (const want of ["Test Artist", "artist@x.test", "1 Road, Town", reader.unsubscribeUrl, "https://x.test/song.zip"]) assert.ok(part.includes(want), want);
  assert.ok(!renderMail({ subject: "S", body: "B", buttonLabel: "Get it", buttonUrl: "song.zip" }, sender, reader).html.includes("Get it"));
});

test("an email that isn't ready says why", () => {
  const ok = { subject: "New song", body: "Hi {name},\n\nIt's out." };
  assert.equal(whatsWrong(ok), null);
  assert.equal(whatsWrong({ ...ok, buttonLabel: "Listen", buttonUrl: "https://x.test" }), null);
  for (const bad of [{ ...ok, subject: " " }, { ...ok, body: "Hi {name},\n\n" }, { ...ok, body: "Hi {first name}, it's out" }, { ...ok, buttonLabel: "Listen" }, { ...ok, buttonUrl: "https://x.test" }]) assert.ok(whatsWrong(bad), JSON.stringify(bad));
});

test("the welcome email carries the gift, uses the artist's words, and can be switched off", () => {
  const gift = "https://x.test/song.zip";
  assert.deepEqual(welcomeFor({}, gift), { ...WELCOME, buttonLabel: "Get your download", buttonUrl: gift });
  assert.deepEqual(welcomeFor({ welcomeSubject: "  " }, null), { ...WELCOME_PLAIN, buttonLabel: "", buttonUrl: "" });
  assert.equal(welcomeFor({ welcomeSubject: "Yo", welcomeBody: "Ta" }, gift)?.subject, "Yo");
  assert.equal(welcomeFor({ welcome: false }, gift), null);
});

test("a database on this computer never sends real email", () => {
  const live = { RESEND_API_KEY: "k", EMAIL_FROM: "a@b.test", NEXT_PUBLIC_APP_URL: "https://b.test" };
  assert.equal(mailConfig({ ...live, NEXT_PUBLIC_SUPABASE_URL: "http://127.0.0.1:54321" }), null);
  assert.equal(mailConfig({ ...live, NEXT_PUBLIC_SUPABASE_URL: "http://127.0.0.1:54321", MAILPIT_URL: "http://127.0.0.1:54324" })?.kind, "mailpit");
  assert.equal(mailConfig({ ...live, NEXT_PUBLIC_SUPABASE_URL: "https://p.supabase.co", MAILPIT_URL: "http://127.0.0.1:54324" })?.kind, "resend");
  assert.equal(mailConfig({ NEXT_PUBLIC_SUPABASE_URL: "https://p.supabase.co" }), null);
});

const resend: MailConfig = { kind: "resend", key: "k", from: "fans@b.test" };
const msg = (n: number): Outgoing => ({ id: `m${n}`, to: `f${n}@x.test`, fromName: 'Test "Artist" <x>', replyTo: "artist@x.test", subject: "S", html: "H", text: "T", unsubscribeUrl: `https://b.test/api/email/unsubscribe/${n}` });
type Call = { url: string; key: string; body: Record<string, unknown> | Record<string, unknown>[] };
function fake(...replies: [number, unknown, Record<string, string>?][]) {
  const calls: Call[] = [];
  const fn = (async (url: string, init: RequestInit) => {
    calls.push({ url, key: (init.headers as Record<string, string>)["idempotency-key"], body: JSON.parse(init.body as string) });
    const [status, body, headers] = replies[Math.min(calls.length, replies.length) - 1];
    if (status === 0) throw new Error("offline");
    return Response.json(body, { status, headers });
  }) as unknown as typeof fetch;
  return { fn, calls };
}

test("a batch goes to Resend once, with a key, tags and one-press unsubscribe", async () => {
  const f = fake([200, { data: [{ id: "r1" }, { id: "r2" }] }]);
  const out = await sendBatch(resend, "b1", [msg(1), msg(2)], f.fn);
  assert.deepEqual(out.done, [{ id: "m1", provider: "r1" }, { id: "m2", provider: "r2" }]);
  assert.equal(f.calls.length, 1);
  assert.equal(f.calls[0].key, "batch-b1");
  const first = (f.calls[0].body as Record<string, unknown>[])[0];
  assert.equal(first.from, '"Test Artist x" <fans@b.test>');
  assert.deepEqual(first.tags, [{ name: "message", value: "m1" }]);
  assert.deepEqual(first.headers, { "List-Unsubscribe": "<https://b.test/api/email/unsubscribe/1>", "List-Unsubscribe-Post": "List-Unsubscribe=One-Click" });
});

test("limits put emails back, and doubt never sends twice", async () => {
  const quota = await sendBatch(resend, "b", [msg(1)], fake([429, { name: "daily_quota_exceeded" }]).fn);
  assert.deepEqual([quota.done, quota.left, quota.wait], [[], ["m1"], 1800]);
  const rate = await sendBatch(resend, "b", [msg(1)], fake([429, { name: "rate_limit_exceeded" }, { "retry-after": "5" }]).fn);
  assert.deepEqual([rate.left, rate.wait], [["m1"], 5]);
  const key = await sendBatch(resend, "b", [msg(1)], fake([403, { name: "validation_error" }]).fn);
  assert.deepEqual(key.left, ["m1"]);
  for (const reply of [[500, {}], [0, {}], [409, { name: "concurrent_idempotent_requests" }]] as [number, unknown][]) {
    const r = await sendBatch(resend, "b", [msg(1)], fake(reply).fn);
    assert.deepEqual([r.done, r.left], [[], []]);
    assert.ok(r.problem);
  }
  const again = await sendBatch(resend, "b", [msg(1)], fake([409, { name: "invalid_idempotent_request" }]).fn);
  assert.deepEqual(again.done, [{ id: "m1" }]);
});

test("one bad address doesn't hold up everyone else", async () => {
  const f = fake([422, { name: "validation_error" }], [200, { id: "r1" }], [422, { name: "validation_error", message: "Invalid to" }], [200, { id: "r3" }]);
  const out = await sendBatch(resend, "b", [msg(1), msg(2), msg(3)], f.fn);
  assert.deepEqual(out.done, [{ id: "m1", provider: "r1" }, { id: "m2", error: "Invalid to" }, { id: "m3", provider: "r3" }]);
  const g = fake([422, {}], [200, { id: "r1" }], [429, { name: "daily_quota_exceeded" }]);
  const part = await sendBatch(resend, "b", [msg(1), msg(2), msg(3)], g.fn);
  assert.deepEqual([part.done.length, part.left], [1, ["m2", "m3"]]);
});

test("only signed, fresh reports are believed", () => {
  const secret = `whsec_${Buffer.from("a test secret").toString("base64")}`;
  const now = 1_800_000_000_000;
  const ts = String(now / 1000);
  const h = (sig: string, t = ts) => new Headers({ "svix-id": "e1", "svix-timestamp": t, "svix-signature": sig });
  const good = sign(secret, "e1", ts, "{}");
  assert.ok(verifySignature(secret, h(good), "{}", now));
  assert.ok(verifySignature(secret, h(`v1,xxxx ${good}`), "{}", now));
  assert.ok(!verifySignature(secret, h(good), "{ }", now));
  assert.ok(!verifySignature("", h(good), "{}", now));
  assert.ok(!verifySignature(secret, h(good), "{}", now + 6 * 60_000));
  assert.ok(!verifySignature(secret, new Headers(), "{}", now));
  // The example published in Svix's own docs, so we agree with them and not just with ourselves.
  assert.equal(
    sign("whsec_MfKQ9r8GKYqrTwjUPD8ILPZIo2LaLaSw", "msg_p5jXN8AQM9LWM0D4loKWxJek", "1614265330", '{"test": 2432232314}'),
    "v1,g0hM9SsE+OTPJTGt/tmIKtSyZlE3uFJELVlNIOLJ1OE=",
  );
});

test("reports: a full inbox isn't a dead address, and other apps' emails are ignored", () => {
  const r = (type: string, data: object = {}) => readReport({ type, data: { email_id: "r1", tags: { message: id }, ...data } });
  assert.equal(r("email.bounced", { bounce: { type: "Permanent" } })?.type, "bounced");
  assert.equal(r("email.bounced", { bounce: { type: "Transient" } })?.type, "failed");
  assert.equal(r("email.complained")?.type, "complained");
  assert.equal(r("email.opened"), null);
  assert.equal(readReport({ type: "email.complained", data: { email_id: "r1", tags: {} } }), null);
  assert.equal(readReport(null), null);
});
