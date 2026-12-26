// Fans' replies coming in through Resend (docs/INBOX.md). Works out who wrote,
// to which artist, and what they said. No imports from the app, so it can be
// tested alone.

export type InboxConfig = { key: string; api: string; domain: string; secret: string };

const local = (url: string | undefined) => /^http:\/\/(127\.0\.0\.1|localhost)(:|\/|$)/.test(url ?? "");
export const TEST_SECRET = "whsec_dGVzdC1pbmJveA=="; // only ever used with a database on this computer

// Null = no inbox: emails come from the shared address and replies go to the
// artist's own. RESEND_RECEIVE_KEY is what switches it on, so it goes in last,
// once the web address can really get email.
// With a database on this computer, mail only comes from the pretend Resend
// (npm run fake:resend).
export function inboxConfig(env: Record<string, string | undefined>): InboxConfig | null {
  if (local(env.NEXT_PUBLIC_SUPABASE_URL)) return local(env.RESEND_RECEIVE_URL) ? { key: "test", api: env.RESEND_RECEIVE_URL!.replace(/\/+$/, ""), domain: "funnel.test", secret: TEST_SECRET } : null;
  const key = (env.RESEND_RECEIVE_KEY ?? "").trim();
  const secret = (env.RESEND_WEBHOOK_SECRET ?? "").trim();
  const domain = (env.EMAIL_FROM ?? "").trim().split("@")[1]?.toLowerCase();
  return key && secret && domain ? { key, api: "https://api.resend.com", domain, secret } : null;
}

const NAME = /^[a-z0-9]+([._-][a-z0-9]+)*$/;
export const isInboxName = (name: string) => name.length >= 2 && name.length <= 40 && NAME.test(name);

const ADDRESS = /^[^@\s<>",;]+@[^@\s<>",;]+\.[^@\s<>",;]+$/;
const addressIn = (v: string) => (/<([^<>]*)>\s*$/.exec(v)?.[1] ?? v).trim().toLowerCase();
const strings = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : typeof v === "string" ? [v] : []);

// Resend's "email.received" report, which has who and to whom but not the words.
export function readReceived(raw: unknown, domain: string): { id: string; names: string[] } | null {
  const e = raw as { type?: string; data?: Record<string, unknown> } | null;
  const id = e?.data?.email_id;
  if (e?.type !== "email.received" || typeof id !== "string" || !/^[\w-]{1,100}$/.test(id)) return null;
  const to = ["to", "cc", "bcc", "received_for"].flatMap((k) => strings(e.data![k])).map(addressIn);
  const names = to.filter((a) => a.endsWith(`@${domain}`)).map((a) => a.slice(0, -domain.length - 1).split("+")[0]);
  return { id, names: [...new Set(names)].filter(isInboxName).slice(0, 10) };
}

export type Incoming = { from: string; name: string | null; subject: string; body: string; messageId: string | null; verified: boolean; files: InboxFile[] };
export type InboxFile = { id: string; name: string; type: string };

const oneLine = (s: string, max: number) => Array.from(s.replace(/[\p{Cc}\p{Cf}\s]+/gu, " ").trim()).slice(0, max).join("");

// The email itself, or why it's left out: "auto" is an out-of-office, a bounce
// or another machine's answer, which would bury the real ones.
export function readEmail(raw: unknown, domain: string): Incoming | "auto" | null {
  const e = raw as Record<string, unknown> | null;
  if (!e || typeof e !== "object") return null;
  const headers = new Map(Object.entries((e.headers ?? {}) as Record<string, unknown>).map(([k, v]) => [k.toLowerCase(), strings(v).join(", ")]));
  const from = addressIn(strings(e.from)[0] ?? "");
  if (!ADDRESS.test(from) || from.length > 254) return null;
  const auto = headers.get("auto-submitted") ?? "no";
  const machine = !/^\s*no\b/i.test(auto) || headers.has("x-autoreply") || headers.has("x-autorespond") || /bulk|junk|list|auto/i.test(headers.get("precedence") ?? "");
  if (machine || /^(mailer-daemon|postmaster|no-?reply|do-?not-?reply)@/.test(from) || from.endsWith(`@${domain}`)) return "auto";

  const shown = /^\s*"?([^"<]*?)"?\s*</.exec(headers.get("from") || (strings(e.from)[0] ?? ""))?.[1] ?? "";
  const name = shown.includes("=?") || shown.includes("@") ? "" : oneLine(shown, 80);
  const text = typeof e.text === "string" && e.text.trim() ? e.text : typeof e.html === "string" ? htmlToText(e.html) : "";
  const messageId = typeof e.message_id === "string" && /^<[^<>\s]{1,500}>$/.test(e.message_id) ? e.message_id : null;
  const checks = e.authentication as { dmarc?: string; spf?: string; dkim?: string } | null | undefined;
  return {
    from,
    name: name || null,
    subject: oneLine(typeof e.subject === "string" ? e.subject : "", 200),
    // A database can't hold the zero character, and half an emoji breaks it too.
    body: text.replace(/\r\n?/g, "\n").replace(/\u0000/g, "").trim().slice(0, 50_000).toWellFormed(),
    messageId,
    verified: checks?.dmarc === "pass" || (checks?.dmarc !== "fail" && checks?.dkim === "pass"),
    files: (Array.isArray(e.attachments) ? (e.attachments as Record<string, unknown>[]) : [])
      .filter((a) => typeof a?.id === "string" && /^[\w-]{1,100}$/.test(a.id))
      .slice(0, 20)
      .map((a) => ({ id: a.id as string, name: oneLine(typeof a.filename === "string" ? a.filename : "", 120) || "File", type: oneLine(typeof a.content_type === "string" ? a.content_type : "", 100) })),
  };
}

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " };

// Only ever shown as plain text, so this only has to read well.
export function htmlToText(html: string): string {
  return html
    .slice(0, 500_000)
    .replace(/<(style|script|head|title)\b[\s\S]*?<\/\1\s*>/gi, "")
    .replace(/<!--[\s\S]*?-->/g, "")
    .replace(/\s+/g, " ")
    .replace(/<br\b[^>]*>/gi, "\n")
    .replace(/<\/(p|div|tr|li|h[1-6]|blockquote)\s*>/gi, "\n")
    .replace(/<[^>]*>/g, "")
    .replace(/&(?:#(\d{1,7})|#x([0-9a-f]{1,6})|(\w{2,6}));/gi, (all, dec, hex, word) => {
      if (word) return ENTITIES[word.toLowerCase()] ?? all;
      const code = dec ? Number(dec) : parseInt(hex, 16);
      return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : "";
    })
    .replace(/[ \t]*\n[ \t]*/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

// A reply carries the email it answers underneath. This finds where that starts,
// so what they wrote shows first. Unsure? Then it's all shown.
const MARKS = [/^[ \t]*On [^\n]{4,200}(?:\n[^\n]{1,200})?wrote:[ \t]*$/m, /^[ \t]*-{2,} ?(?:Original|Forwarded) Message/im, /^_{8,}[ \t]*\n+From: /m, /^\*?From:\*? [^\n]+\n\*?(?:Sent|Date):\*? /m, /^>/m];

export function splitQuote(text: string): { said: string; quoted: string } {
  const at = Math.min(...MARKS.map((m) => m.exec(text)?.index ?? Infinity));
  if (at === Infinity || !text.slice(0, at).trim()) return { said: text.trim(), quoted: "" };
  const quoted = text.slice(at).trim();
  // Something typed under the quoted lines is part of the answer.
  const lines = quoted.split("\n");
  const last = lines.findLastIndex((l) => l.startsWith(">"));
  if (last >= 0 && lines.slice(last + 1).some((l) => l.trim())) return { said: text.trim(), quoted: "" };
  return { said: text.slice(0, at).trim(), quoted };
}

export const answerSubject = (subject: string) => (/^\s*re:/i.test(subject) ? subject.trim() : `Re: ${subject.trim()}`.trim()).slice(0, 200);

// "gone": Resend no longer has it (it keeps emails for 30 days).
export async function askResend(c: InboxConfig, path: string, fetchFn: typeof fetch = fetch): Promise<{ ok: true; body: unknown } | { ok: false; gone: boolean; problem: string }> {
  try {
    const res = await fetchFn(`${c.api}/emails/receiving/${path}`, { headers: { authorization: `Bearer ${c.key}` }, signal: AbortSignal.timeout(8000) });
    if (res.ok) return { ok: true, body: await res.json() };
    return { ok: false, gone: res.status === 404, problem: `${res.status}` };
  } catch (e) {
    return { ok: false, gone: false, problem: (e as Error).name };
  }
}
