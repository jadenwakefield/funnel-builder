import { createHash, timingSafeEqual } from "node:crypto";

// Talks to Telegram, and writes the new-fan message (docs/ALERTS.md). No
// imports from the app, so it can be tested alone.

export type Telegram = { token: string; api: string };
export type AlertFan = { email: string; name: string | null; city: string | null; from: string | null; music?: boolean; known?: boolean };
export type Alert = { chat: number; ids: string[]; total: number; fans: AlertFan[] };

const local = (url: string | undefined) => /^http:\/\/(127\.0\.0\.1|localhost)(:|\/|$)/.test(url ?? "");

// With a database on this computer, alerts only ever go to the pretend Telegram
// (npm run fake:telegram), so testing can't buzz a real phone or move the live
// bot. Null = phone alerts are off.
export function telegramConfig(env: Record<string, string | undefined>): Telegram | null {
  const token = (env.TELEGRAM_BOT_TOKEN ?? "").trim();
  if (local(env.NEXT_PUBLIC_SUPABASE_URL)) return local(env.TELEGRAM_API_URL) ? { token: token || "1:test", api: env.TELEGRAM_API_URL!.replace(/\/+$/, "") } : null;
  return /^\d+:[\w-]+$/.test(token) && /^https:\/\//.test(env.NEXT_PUBLIC_APP_URL ?? "") ? { token, api: "https://api.telegram.org" } : null;
}

// Telegram sends this back with every message, so we know it's really them.
// Made from the bot's token, so there's no second secret to look after.
export const webhookSecret = (token: string) => createHash("sha256").update(`webhook:${token}`).digest("hex");
export const hashCode = (code: string) => createHash("sha256").update(code).digest("hex");

export function fromTelegram(token: string, headers: Headers): boolean {
  const want = Buffer.from(webhookSecret(token));
  const got = Buffer.from(headers.get("x-telegram-bot-api-secret-token") ?? "");
  return got.length === want.length && timingSafeEqual(got, want);
}

// "gone": that chat blocked the bot or was deleted, so stop trying.
export type Reply = { ok: true; result: unknown } | { ok: false; gone: boolean; problem: string };

export async function telegram(t: Telegram, method: string, body: unknown = {}, fetchFn: typeof fetch = fetch): Promise<Reply> {
  try {
    const res = await fetchFn(`${t.api}/bot${t.token}/${method}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body), signal: AbortSignal.timeout(10_000) });
    const json = (await res.json().catch(() => null)) as { ok?: boolean; result?: unknown; description?: string } | null;
    if (res.ok && json?.ok) return { ok: true, result: json.result };
    const why = json?.description ?? "";
    return { ok: false, gone: res.status === 403 || (res.status === 400 && /chat not found/i.test(why)), problem: `${res.status} ${why}`.trim().slice(0, 200) };
  } catch (e) {
    // The name only: the full message can hold the address, and the token is in it.
    return { ok: false, gone: false, problem: (e as Error).name };
  }
}

// Fans type their own name and city: keep each on one line, and short enough that
// ten fans always fit in one message (Telegram takes 4,096 characters).
const line = (s: string | null) => Array.from((s ?? "").replace(/\s+/g, " ").trim()).slice(0, 40).join("");

export function alertText(a: Pick<Alert, "ids" | "total" | "fans">): string {
  const who = (f: AlertFan) => (line(f.name) ? `${line(f.name)} (${f.email})` : f.email);
  const where = (f: AlertFan) => [line(f.city), line(f.from)].filter(Boolean).join(" · ");
  const total = `${a.total.toLocaleString("en-AU")} ${a.total === 1 ? "fan" : "fans"} on your list.`;
  if (a.ids.length === 1 && a.fans.length === 1) {
    const f = a.fans[0];
    return [f.known ? "A fan of yours makes music too 🎤" : "New fan 🎉", who(f), f.music && !f.known ? "Makes music too 🎤" : "", where(f), "", total].filter((s, i) => s || i === 4).join("\n");
  }
  const more = a.ids.length - a.fans.length;
  return [a.fans.some((f) => f.known) ? `${a.ids.length} fans joined 🎉` : `${a.ids.length} new fans 🎉`, ...a.fans.map((f) => `• ${who(f)}${where(f) ? `, ${where(f)}` : ""}${f.music ? " 🎤 makes music" : ""}`), ...(more > 0 ? [`and ${more} more`] : []), "", total].join("\n");
}

// A fan wrote back. Their words stay in the builder.
export const replyText = (name: string | null, email: string) => `${line(name) || email} wrote to you 💬`;

// Plain text, no formatting mode, so nothing a fan types can change the message.
export function alertMessage(chat: number, text: string, base: string, button = { text: "See your fans", path: "/fans" }) {
  return {
    chat_id: chat,
    text,
    link_preview_options: { is_disabled: true },
    ...(base.startsWith("https://") ? { reply_markup: { inline_keyboard: [[{ text: button.text, url: `${base}${button.path}` }]] } } : {}),
  };
}

// What somebody wrote to the bot. Only private chats: never a group, where
// everyone in it would see fans' addresses.
export function readUpdate(raw: unknown): { chat: number; name: string; command: "start" | "stop" | "other"; code: string } | null {
  const m = (raw as { message?: { chat?: { id?: number; type?: string; first_name?: string; last_name?: string }; text?: string } } | null)?.message;
  if (!m || m.chat?.type !== "private" || !Number.isSafeInteger(m.chat.id) || typeof m.text !== "string") return null;
  const [word, code = ""] = m.text.trim().split(/\s+/);
  const command = word === "/start" ? "start" : word === "/stop" ? "stop" : "other";
  return { chat: m.chat.id!, name: line([m.chat.first_name, m.chat.last_name].filter(Boolean).join(" ")), command, code: /^[\w-]{20,64}$/.test(code) ? code : "" };
}
