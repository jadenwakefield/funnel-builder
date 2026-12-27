import "server-only";
import { APP_URL, markPageLinks } from "@/lib/site";
import { createAdminClient } from "@/lib/supabase/admin";
import { markSurveyLinks } from "@/lib/surveys/survey";
import { inboxConfig } from "./inbox";
import { renderMail } from "./render";
import { mailConfig, sendBatch, type Outgoing } from "./transport";

// Sends what's waiting in the queue (migration 0012). Called right after
// something is queued, and every 5 minutes by Netlify's timer for anything left
// over: later steps of a big send, emails held back by a daily limit, and the
// next email for fans part-way through a sequence (migration 0015).

type Claimed = {
  id: string;
  to: string;
  name: string | null;
  token: string;
  from_name: string;
  reply_to: string;
  address: string;
  subject: string;
  body: string;
  button_label: string;
  button_url: string;
  song_title?: string;
  song_cover?: string;
  song_url?: string;
  gift_url?: string;
};

// Are fans' replies coming into the builder? Then this is the web address they come to.
export const inboxDomain = () => (canSend() ? (inboxConfig(process.env)?.domain ?? null) : null);

export const canSend = () => mailConfig(process.env) !== null;

// The address fans see next to the artist's name, or null while sending is off.
export const sendsFrom = () => mailConfig(process.env)?.from ?? null;

export function mailLog(event: string, more: Record<string, unknown> = {}) {
  console.log(JSON.stringify({ scope: "email", event, ...more })); // never addresses or words
}

// Links in emails always point at the builder itself.
export const mailBase = (request?: Request) => APP_URL || (request ? new URL(request.url).origin : "http://localhost:3100");

function toOutgoing(m: Claimed, base: string, address?: string, host?: string): Outgoing {
  const replyTo = address ?? m.reply_to;
  // A link to a survey, party or funnel page carries this email's id, so it knows which fan this is.
  const own = (text: string) => markPageLinks(markSurveyLinks(text, base, `m=${m.id}`), base, `m=${m.id}`, host);
  const mail = renderMail(
    { subject: m.subject, body: own(m.body), buttonLabel: m.button_label, buttonUrl: own(m.button_url), songTitle: m.song_title, songCover: m.song_cover, songUrl: m.song_url, giftUrl: m.gift_url },
    { fromName: m.from_name, replyTo, address: m.address },
    { name: m.name, unsubscribeUrl: `${base}/u/${m.token}` },
  );
  return { ...mail, id: m.id, to: m.to, fromName: m.from_name, fromEmail: address, replyTo, unsubscribeUrl: `${base}/api/email/unsubscribe/${m.token}` };
}

// Each email's own address, once there's an inbox. If that can't be read, the
// emails still go, the way they did before.
async function sendersOf(db: NonNullable<ReturnType<typeof createAdminClient>>, ids: string[]): Promise<Map<string, string>> {
  const domain = inboxDomain();
  if (!domain) return new Map();
  const { data, error } = await db.rpc("inbox_senders", { p_messages: ids });
  if (error) mailLog("senders_failed", { code: error.code });
  return new Map(((data ?? []) as { id: string; name: string }[]).map((r) => [r.id, `${r.name}@${domain}`]));
}

// The web address each email's artist has connected (migration 0020), so links to
// their pages are known. If that can't be read, the emails still go.
async function hostsOf(db: NonNullable<ReturnType<typeof createAdminClient>>, ids: string[]): Promise<Map<string, string>> {
  const { data, error } = await db.rpc("message_hosts", { p_messages: ids });
  if (error) mailLog("hosts_failed", { code: error.code });
  return new Map(((data ?? []) as { id: string; host: string }[]).map((r) => [r.id, r.host]));
}

export async function runQueue(base: string, budgetMs = 20_000): Promise<{ sent: number; failed: number }> {
  const config = mailConfig(process.env);
  const db = createAdminClient();
  const total = { sent: 0, failed: 0 };
  if (!config || !db) return total;
  const stopAt = Date.now() + budgetMs;

  // Queue the sequence emails that are due, 1,000 fans at a time.
  while (Date.now() < stopAt) {
    const { data, error } = await db.rpc("email_sequence_due");
    if (error) mailLog("due_failed", { code: error.code });
    if (error || (data as number) < 1000) break;
  }

  while (Date.now() < stopAt) {
    const { data, error } = await db.rpc("email_claim");
    if (error) {
      mailLog("claim_failed", { code: error.code });
      break;
    }
    const claim = data as { batch: string; messages: Claimed[] } | null;
    if (!claim?.messages?.length) break;

    const ids = claim.messages.map((m) => m.id);
    const [senders, hosts] = await Promise.all([sendersOf(db, ids), hostsOf(db, ids)]);
    const out = await sendBatch(config, claim.batch, claim.messages.map((m) => toOutgoing(m, base, senders.get(m.id), hosts.get(m.id))));
    if (out.done.length) {
      const saved = await db.rpc("email_sent", { p_results: out.done });
      if (saved.error) mailLog("save_failed", { code: saved.error.code, batch: claim.batch });
    }
    if (out.left.length) {
      const back = await db.rpc("email_release", { p_ids: out.left, p_wait_seconds: out.wait });
      if (back.error) mailLog("release_failed", { code: back.error.code, batch: claim.batch });
    }
    total.sent += out.done.filter((d) => !d.error).length;
    total.failed += out.done.filter((d) => d.error).length;
    if (out.problem) {
      mailLog("held_back", { batch: claim.batch, problem: out.problem, wait: out.wait });
      break;
    }
  }
  if (total.sent || total.failed) mailLog("ran", total);
  return total;
}

// One email outside the queue: a test to the artist themselves, or an alert.
export async function sendDirect(m: Outgoing): Promise<string | null> {
  const config = mailConfig(process.env);
  if (!config) return "Emails aren't switched on yet.";
  const out = await sendBatch(config, m.id, [m]);
  if (out.done[0] && !out.done[0].error) return null;
  mailLog("direct_failed", { problem: out.problem ?? out.done[0]?.error });
  return "That didn't send. Try again soon.";
}
