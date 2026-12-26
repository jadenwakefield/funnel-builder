// Hands emails to Resend, or to the test inbox on this computer (Mailpit, part
// of the local Supabase). No imports from the app, so it can be tested alone.
import { seenAs } from "./seen.ts";

export type MailConfig = { kind: "resend"; key: string; from: string } | { kind: "mailpit"; url: string; from: string };

export type Outgoing = {
  id: string; // the email_messages row, sent along so delivery reports find it
  to: string;
  fromName: string;
  fromEmail?: string; // the artist's inbox address (docs/INBOX.md). Without it, the shared one
  replyTo: string;
  inReplyTo?: string | null; // the email this answers, so it joins that conversation in their mail app
  subject: string;
  html: string;
  text: string;
  unsubscribeUrl: string | null; // one press in the mail app (a POST), no page. null: not a fan email
};

export type Outcome = {
  done: { id: string; provider?: string; error?: string }[];
  left: string[]; // certainly not sent: try again after `wait` seconds
  wait: number;
  problem?: string; // for the log
  // Anything in neither list may or may not have gone. It stays claimed, and is
  // tried again later under the same key, which Resend won't send twice.
};

const local = (url: string | undefined) => /^http:\/\/(127\.0\.0\.1|localhost)(:|\/|$)/.test(url ?? "");

// With a database on this computer, email only ever goes to the test inbox, so
// nothing done here can reach a real fan. Null = sending is off.
export function mailConfig(env: Record<string, string | undefined>): MailConfig | null {
  if (local(env.NEXT_PUBLIC_SUPABASE_URL)) return local(env.MAILPIT_URL) ? { kind: "mailpit", url: env.MAILPIT_URL!.replace(/\/+$/, ""), from: "fans@funnel.test" } : null;
  const key = (env.RESEND_API_KEY ?? "").trim();
  const from = (env.EMAIL_FROM ?? "").trim();
  return key && /^[^@\s<>"]+@[^@\s<>"]+\.[^@\s<>"]+$/.test(from) && /^https:\/\//.test(env.NEXT_PUBLIC_APP_URL ?? "") ? { kind: "resend", key, from } : null;
}

const displayName = (name: string) => `"${name.replace(/["\\<>\r\n]/g, "").trim()}"`;
const unsubscribeHeaders = (url: string) => ({ "List-Unsubscribe": `<${url}>`, "List-Unsubscribe-Post": "List-Unsubscribe=One-Click" });

const headersFor = (m: Outgoing): Record<string, string> => ({
  ...(m.unsubscribeUrl ? unsubscribeHeaders(m.unsubscribeUrl) : {}),
  ...(m.inReplyTo ? { "In-Reply-To": m.inReplyTo, References: m.inReplyTo } : {}),
});

const forResend = (from: string, m: Outgoing) => ({
  from: `${displayName(m.fromName)} <${m.fromEmail ? seenAs(m.fromEmail) : from}>`,
  to: [m.to],
  // With their name on it, that's what a fan sees when they press reply.
  reply_to: m.fromEmail ? `${displayName(m.fromName)} <${m.replyTo}>` : m.replyTo,
  subject: m.subject,
  html: m.html,
  text: m.text,
  headers: m.unsubscribeUrl || m.inReplyTo ? headersFor(m) : undefined,
  tags: [{ name: "message", value: m.id }],
});

type Reply = { ok: true; body: unknown } | { ok: false; status: number; name: string; message: string; retryAfter: number };

async function post(url: string, body: unknown, headers: Record<string, string>, fetchFn: typeof fetch): Promise<Reply> {
  try {
    const res = await fetchFn(url, { method: "POST", headers: { "content-type": "application/json", ...headers }, body: JSON.stringify(body), signal: AbortSignal.timeout(15_000) });
    const json = (await res.json().catch(() => null)) as { name?: string; message?: string; error?: { name?: string; message?: string } } | null;
    if (res.ok) return { ok: true, body: json };
    const e = json?.error ?? json;
    return { ok: false, status: res.status, name: e?.name ?? "", message: e?.message ?? "", retryAfter: Number(res.headers.get("retry-after")) || 0 };
  } catch (e) {
    return { ok: false, status: 0, name: "network", message: (e as Error).message, retryAfter: 0 };
  }
}

const HALF_HOUR = 1800;

// What a refusal means for the emails in it.
function verdict(r: Extract<Reply, { ok: false }>): "sent_before" | "bad" | "unknown" | { wait: number } {
  if (r.status === 409) return r.name === "invalid_idempotent_request" ? "sent_before" : "unknown";
  if (r.status === 429) return { wait: /quota/.test(r.name) ? HALF_HOUR : Math.max(r.retryAfter, 2) };
  if (r.status === 401 || r.status === 403) return { wait: HALF_HOUR }; // the key or the web address, not the email
  if (r.status === 400 || r.status === 422) return "bad";
  return "unknown";
}

export async function sendBatch(config: MailConfig, batch: string, messages: Outgoing[], fetchFn: typeof fetch = fetch): Promise<Outcome> {
  const out: Outcome = { done: [], left: [], wait: 0 };
  if (config.kind === "mailpit") {
    for (const m of messages) {
      const r = await post(
        `${config.url}/api/v1/send`,
        {
          From: { Email: m.fromEmail ? seenAs(m.fromEmail) : config.from, Name: m.fromName },
          To: [{ Email: m.to }],
          ReplyTo: [{ Email: m.replyTo, Name: m.fromEmail ? m.fromName : "" }],
          Subject: m.subject,
          HTML: m.html,
          Text: m.text,
          Headers: headersFor(m),
        },
        {},
        fetchFn,
      );
      out.done.push(r.ok ? { id: m.id, provider: String((r.body as { ID?: string } | null)?.ID ?? "") } : { id: m.id, error: r.message || "test inbox refused it" });
    }
    return out;
  }

  const auth = { authorization: `Bearer ${config.key}` };
  const all = await post("https://api.resend.com/emails/batch", messages.map((m) => forResend(config.from, m)), { ...auth, "idempotency-key": `batch-${batch}` }, fetchFn);
  if (all.ok) {
    const ids = (all.body as { data?: { id?: string }[] } | null)?.data ?? [];
    out.done = messages.map((m, i) => ({ id: m.id, provider: ids[i]?.id }));
    return out;
  }
  const v = verdict(all);
  const problem = `${all.status} ${all.name}: ${all.message}`.slice(0, 300);
  if (v === "sent_before") return { ...out, done: messages.map((m) => ({ id: m.id })) };
  if (v === "unknown") return { ...out, problem };
  if (v !== "bad") return { ...out, left: messages.map((m) => m.id), wait: v.wait, problem };

  // One bad address makes Resend refuse the whole batch, so send them one by one.
  for (const [i, m] of messages.entries()) {
    const r = await post("https://api.resend.com/emails", forResend(config.from, m), { ...auth, "idempotency-key": `message-${m.id}` }, fetchFn);
    if (r.ok) {
      out.done.push({ id: m.id, provider: (r.body as { id?: string } | null)?.id });
      continue;
    }
    const one = verdict(r);
    if (one === "sent_before") out.done.push({ id: m.id });
    else if (one === "bad") out.done.push({ id: m.id, error: r.message || r.name || "refused" });
    else if (one === "unknown") out.problem = `${r.status} ${r.name}`;
    else return { ...out, left: messages.slice(i).map((x) => x.id), wait: one.wait, problem: `${r.status} ${r.name}` };
  }
  return out;
}
