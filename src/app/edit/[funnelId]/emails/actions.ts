"use server";

import { randomUUID } from "node:crypto";
import { refresh } from "next/cache";
import { after } from "next/server";
import { builderBase } from "@/app/connections/origin";
import { loadDraft, loadPage, myAddress } from "@/lib/funnels";
import { renderMail } from "@/lib/mail/render";
import { canSend, mailLog, runQueue, sendDirect } from "@/lib/mail/run";
import { asMail, cleanEmails, giftIn, problems, type SequenceEmail } from "@/lib/mail/sequence";
import { mySender, mySequence } from "@/lib/mail/store";
import { pageIn } from "@/lib/site";
import { createClient } from "@/lib/supabase/server";
import { mySurveys } from "@/lib/surveys/store";
import { markSurveyLinks } from "@/lib/surveys/survey";
import { asked } from "@/lib/surveys/who";

// The buttons on a funnel's Emails screen. The artist comes from the session,
// and the database checks the funnel is theirs (migration 0015).

export type Result = { ok: true; message?: string } | { ok: false; error: string };
export type Saved = { ok: true; version: number } | { ok: false; error: string };

const UUID = /^[0-9a-f-]{36}$/i;
const FAILED = "That didn't work. Check your internet and try again.";
const OFF = "Emails aren't switched on for this builder yet.";
const REASONS: Record<string, string> = {
  "changed elsewhere": "These emails were changed in another tab. Refresh this page to see the newest ones.",
  "no emails": "Add an email first.",
  "no sender": "First set who your emails are from, on the main Emails page.",
  "sending paused": "Your emails are paused, so this can't start.",
  "not on": "Turn the sequence on first.",
  "email not found": "That email isn't live yet. Refresh the page and try again.",
  "too big": "That's too much to save. Shorten an email.",
};
const why = (e: { message: string }) => REASONS[e.message] ?? FAILED;

export async function saveSequence(funnelId: string, emails: SequenceEmail[], version: number): Promise<Saved> {
  const clean = cleanEmails(emails);
  if (!UUID.test(funnelId) || !clean || !Number.isInteger(version)) return { ok: false, error: FAILED };
  const { data, error } = await (await createClient()).rpc("email_sequence_save", { p_funnel_id: funnelId, p_emails: clean, p_version: version });
  if (error) return { ok: false, error: REASONS[error.message] ?? "That didn't save. Check your internet." };
  return { ok: true, version: data as number };
}

// Turns it on, turns it back on after a pause, or puts changes live. The
// screen saves first, so what goes live is the version the artist is looking at.
export async function goLive(funnelId: string, version: number): Promise<Result> {
  if (!canSend()) return { ok: false, error: OFF };
  if (!UUID.test(funnelId)) return { ok: false, error: FAILED };
  const [sequence, surveys] = await Promise.all([mySequence(funnelId), mySurveys()]);
  if (!sequence?.draft.length) return { ok: false, error: REASONS["no emails"] };
  const first = problems(sequence.draft, surveys.map(asked))[0];
  if (first) return { ok: false, error: `Email ${first.number}: ${first.problem}` };
  const [base, { host }] = await Promise.all([builderBase(), myAddress()]);
  // A button to a funnel page that isn't live, or has moved, would take fans nowhere.
  for (const [i, e] of sequence.draft.entries()) {
    const to = pageIn(e.button_url, base, host);
    const page = to && (await loadPage(to.at, to.slug))?.funnel;
    if (to && (!page || (to.step && !page.steps.some((s) => s.slug === to.step)))) {
      return { ok: false, error: `Email ${i + 1}: its button goes to a page that isn't live. Publish your funnel first, or change the link.` };
    }
  }
  const { error } = await (await createClient()).rpc("email_sequence_on", { p_funnel_id: funnelId, p_version: version });
  if (error) return { ok: false, error: why(error) };
  mailLog("sequence_on", { funnel: funnelId, emails: sequence.draft.length });
  after(() => runQueue(base));
  refresh();
  return { ok: true };
}

export async function pauseSequence(funnelId: string): Promise<Result> {
  if (!UUID.test(funnelId)) return { ok: false, error: FAILED };
  const { error } = await (await createClient()).rpc("email_sequence_pause", { p_funnel_id: funnelId });
  if (error) return { ok: false, error: why(error) };
  mailLog("sequence_paused", { funnel: funnelId });
  refresh();
  return { ok: true };
}

export async function addFans(funnelId: string, emailId: string, here: boolean): Promise<Result> {
  if (!canSend()) return { ok: false, error: OFF };
  if (!UUID.test(funnelId) || !UUID.test(emailId)) return { ok: false, error: FAILED };
  const draft = await loadDraft(funnelId);
  const { data, error } = await (await createClient()).rpc("email_sequence_add", { p_funnel_id: funnelId, p_step: emailId, p_here: here === true, p_gift: giftIn(draft?.live?.steps ?? []) });
  if (error) return { ok: false, error: why(error) };
  const n = data as number;
  mailLog("sequence_added", { funnel: funnelId, fans: n });
  const base = await builderBase();
  after(() => runQueue(base));
  refresh();
  return { ok: true, message: n === 1 ? "1 fan added. Their first email is on its way." : `${n.toLocaleString("en-AU")} fans added. Their first emails are on their way${n > 100 ? ", in steps" : ""}.` };
}

// To the artist's own login address, and nobody else.
export async function testEmail(funnelId: string, email: SequenceEmail, first: boolean): Promise<Result> {
  if (!canSend()) return { ok: false, error: OFF };
  const [clean] = cleanEmails([email]) ?? [];
  if (!clean || !UUID.test(funnelId)) return { ok: false, error: FAILED };
  const [{ sender, loginEmail }, draft] = await Promise.all([mySender(), loadDraft(funnelId)]);
  if (!draft) return { ok: false, error: FAILED };
  if (!sender) return { ok: false, error: REASONS["no sender"] };
  if (sender.paused_at) return { ok: false, error: "Your emails are paused." };
  const base = await builderBase();
  const unsubscribeUrl = `${base}/u/test`;
  const own = (text: string) => markSurveyLinks(text, base, "test=1"); // a test saves no answers
  const gift = first ? giftIn((draft.live ?? draft.funnel).steps) : "";
  const mail = renderMail(
    { ...asMail({ ...clean, body: own(clean.body), button_url: own(clean.button_url) }, gift), subject: `Test: ${clean.subject || "(no subject)"}` },
    { fromName: sender.from_name, replyTo: sender.reply_to, address: sender.address },
    { name: null, unsubscribeUrl },
  );
  const problem = await sendDirect({ ...mail, id: randomUUID(), to: loginEmail, fromName: sender.from_name, fromEmail: sender.inbox ?? undefined, replyTo: sender.reply_to, unsubscribeUrl });
  return problem ? { ok: false, error: problem } : { ok: true, message: `Sent to ${loginEmail}. Check how it looks on your phone.` };
}
