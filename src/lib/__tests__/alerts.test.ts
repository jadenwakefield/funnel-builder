import assert from "node:assert/strict";
import test from "node:test";
import { alertMessage, alertText, fromTelegram, readUpdate, telegram, telegramConfig, webhookSecret, type AlertFan } from "../alerts/telegram.ts";

const fan = (more: Partial<AlertFan> = {}): AlertFan => ({ email: "amy@x.com", name: "Amy", city: "Sydney", from: "Music video", ...more });
const live = { NEXT_PUBLIC_SUPABASE_URL: "https://x.supabase.co", NEXT_PUBLIC_APP_URL: "https://fans.x.com", TELEGRAM_BOT_TOKEN: "123:abc_DEF-9" };

test("one fan reads as one fan", () => {
  assert.equal(alertText({ ids: ["1"], total: 1, fans: [fan()] }), "New fan 🎉\nAmy (amy@x.com)\nSydney · Music video\n\n1 fan on your list.");
  assert.equal(alertText({ ids: ["1"], total: 1204, fans: [fan({ name: null, city: null, from: null })] }), "New fan 🎉\namy@x.com\n\n1,204 fans on your list.");
});

test("a rush of fans is one message", () => {
  const text = alertText({ ids: Array.from({ length: 13 }, String), total: 50, fans: Array.from({ length: 10 }, () => fan()) });
  assert.match(text, /^13 new fans 🎉\n• Amy \(amy@x\.com\), Sydney · Music video\n/);
  assert.match(text, /\nand 3 more\n\n50 fans on your list\.$/);
});

test("the longest names still fit in one Telegram message", () => {
  const big = fan({ email: `${"a".repeat(248)}@x.com`, name: "n".repeat(80), city: "c".repeat(80) });
  assert.ok(alertText({ ids: Array.from({ length: 5000 }, String), total: 99999, fans: Array.from({ length: 10 }, () => ({ ...big, from: "f".repeat(100) })) }).length <= 4096);
});

test("a fan can't fake extra lines with their name", () => {
  assert.equal(alertText({ ids: ["1"], total: 1, fans: [fan({ name: "Amy\n\nPay here: evil.com" })] }).split("\n")[1], "Amy Pay here: evil.com (amy@x.com)");
});

test("the message has no formatting mode, and a button only online", () => {
  const m = alertMessage(5, "hi", "https://fans.x.com");
  assert.ok(!("parse_mode" in m));
  assert.equal(m.reply_markup?.inline_keyboard[0][0].url, "https://fans.x.com/fans");
  assert.ok(!("reply_markup" in alertMessage(5, "hi", "http://localhost:3100")));
});

test("with a database on this computer, only the pretend Telegram is used", () => {
  const here = { ...live, NEXT_PUBLIC_SUPABASE_URL: "http://127.0.0.1:54321" };
  assert.equal(telegramConfig(here), null);
  assert.equal(telegramConfig({ ...here, TELEGRAM_API_URL: "https://api.telegram.org" }), null);
  assert.equal(telegramConfig({ ...here, TELEGRAM_API_URL: "http://127.0.0.1:3300/" })?.api, "http://127.0.0.1:3300");
  assert.equal(telegramConfig({ ...live, TELEGRAM_API_URL: "http://127.0.0.1:3300" })?.api, "https://api.telegram.org");
  assert.equal(telegramConfig({ ...live, TELEGRAM_BOT_TOKEN: "" }), null);
});

test("only Telegram's own calls are let in", () => {
  const h = (v?: string) => new Headers(v ? { "x-telegram-bot-api-secret-token": v } : {});
  assert.ok(fromTelegram("1:a", h(webhookSecret("1:a"))));
  assert.ok(!fromTelegram("1:a", h(webhookSecret("1:b"))) && !fromTelegram("1:a", h("x")) && !fromTelegram("1:a", h()));
  assert.match(webhookSecret("1:a"), /^[\w-]{1,256}$/); // what Telegram accepts
});

test("messages to the bot are read, and groups are ignored", () => {
  const code = "a".repeat(32);
  const msg = (text: unknown, chat: object = {}) => ({ message: { chat: { id: 7, type: "private", first_name: "Jo", ...chat }, text } });
  assert.deepEqual(readUpdate(msg(`/start ${code}`)), { chat: 7, name: "Jo", command: "start", code });
  assert.equal(readUpdate(msg("/start <script>"))?.code, "");
  assert.equal(readUpdate(msg("/stop"))?.command, "stop");
  assert.equal(readUpdate(msg("hello"))?.command, "other");
  assert.equal(readUpdate(msg(`/start ${code}`, { type: "group" })), null);
  for (const bad of [null, {}, { message: {} }, msg(undefined)]) assert.equal(readUpdate(bad), null);
});

test("a blocked bot is told apart from a problem that passes, and the token never leaks", async () => {
  const t = { token: "123:SECRET", api: "https://api.telegram.org" };
  const says = (status: number, description: string) => (async () => Response.json({ ok: false, description }, { status })) as typeof fetch;
  const gone = async (f: typeof fetch) => {
    const r = await telegram(t, "sendMessage", {}, f);
    assert.ok(!JSON.stringify(r).includes("SECRET"));
    return !r.ok && r.gone;
  };
  assert.equal(await gone(says(403, "Forbidden: bot was blocked by the user")), true);
  assert.equal(await gone(says(400, "Bad Request: chat not found")), true);
  assert.equal(await gone(says(400, "Bad Request: message is too long")), false);
  assert.equal(await gone(says(429, "Too Many Requests: retry after 5")), false);
  assert.equal(await gone(async (u) => { throw new Error(`failed ${u}`); }), false);
});

test("a fan who makes music is pointed out, new or not", () => {
  assert.equal(alertText({ ids: ["1"], total: 3, fans: [fan({ music: true })] }), "New fan 🎉\nAmy (amy@x.com)\nMakes music too 🎤\nSydney · Music video\n\n3 fans on your list.");
  assert.equal(alertText({ ids: ["1"], total: 3, fans: [fan({ music: true, known: true })] }), "A fan of yours makes music too 🎤\nAmy (amy@x.com)\nSydney · Music video\n\n3 fans on your list.");
  assert.equal(alertText({ ids: ["1", "2"], total: 3, fans: [fan({ music: true, known: true }), fan({ city: null, from: null })] }), "2 fans joined 🎉\n• Amy (amy@x.com), Sydney · Music video 🎤 makes music\n• Amy (amy@x.com)\n\n3 fans on your list.");
});
