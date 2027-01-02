"use server";

import { randomUUID } from "node:crypto";
import { refresh } from "next/cache";
import { redirect } from "next/navigation";
import { after } from "next/server";
import { builderBase } from "@/app/connections/origin";
import { cityKey } from "@/lib/cities";
import { EMAIL } from "@/lib/consent";
import { listMyFans } from "@/lib/fans";
import { renderMail, whatsWrong } from "@/lib/mail/render";
import { isInboxName } from "@/lib/mail/inbox";
import { canSend, inboxDomain, mailLog, runQueue, sendDirect } from "@/lib/mail/run";
import { mySender, type EmailWords } from "@/lib/mail/store";
import { createClient } from "@/lib/supabase/server";
import { mySurvey, surveyAnswers } from "@/lib/surveys/store";
import { markSurveyLinks } from "@/lib/surveys/survey";
import { asked, cleanWho, fits, whoProblem } from "@/lib/surveys/who";

// The Emails pages' buttons. The artist always comes from the session, and the
// database checks every email is theirs and still a draft (migration 0012).

export type FormState = { error?: string; saved?: boolean };
export type Result = { ok: true; message?: string } | { ok: false; error: string };

const FAILED = "That didn't work. Try again.";
const OFF = "Emails aren't switched on for this builder yet.";
const UUID = /^[0-9a-f-]{36}$/i;
const field = (form: FormData, key: string) => String(form.get(key) ?? "").trim();

export async function saveSender(_prev: FormState, form: FormData): Promise<FormState> {
  const name = field(form, "from_name").replace(/\s+/g, " ");
  const db = await createClient();
  const inbox = inboxDomain();
  // With an inbox there's no reply address to ask for. The old one is kept, in case it's ever switched off.
  const replyTo = inbox ? await keptReplyTo(db) : field(form, "reply_to").toLowerCase();
  const own = form.has("inbox_name") ? field(form, "inbox_name").toLowerCase() : null;
  const address = field(form, "address").replace(/\s+/g, " ");
  if (!name || name.length > 60 || /[<>"]/.test(name)) return { error: "Enter the name fans know you by, up to 60 characters, without < > or quote marks." };
  if (!EMAIL.test(replyTo) || /[<>",;]/.test(replyTo)) return { error: "Enter a real email address for replies." };
  if (address.length > 200) return { error: "Keep the postal address under 200 characters." };
  if (inbox && own !== null && !isInboxName(own)) return { error: "Your address needs 2 to 40 letters and numbers, with no spaces. Dots and dashes are fine in the middle." };
  const { error } = await db.rpc("save_email_account", { p_from_name: name, p_reply_to: replyTo, p_address: address });
  if (error) return { error: "That didn't save. Try again." };
  if (inbox && own !== null) {
    const { data: said, error: failed } = await db.rpc("set_inbox_name", { p_name: own });
    if (failed || said !== "saved") return { error: said === "taken" ? `${own}@${inbox} is taken. Try another.` : said === "too_many" ? "You've changed your address too many times. Go back to one you've used before." : "Your address didn't save. Try again." };
  }
  refresh();
  return { saved: true };
}

async function keptReplyTo(db: Awaited<ReturnType<typeof createClient>>): Promise<string> {
  const { data } = await db.from("email_accounts").select("reply_to").maybeSingle();
  if (data) return data.reply_to;
  return (await db.auth.getUser()).data.user?.email?.toLowerCase() ?? "";
}

const text = (v: unknown, max: number) => (typeof v === "string" ? v.slice(0, max) : "");

function tidy(w: EmailWords): EmailWords {
  const url = text(w.button_url, 2000).trim();
  return {
    subject: text(w.subject, 150),
    body: text(w.body, 20000),
    button_label: text(w.button_label, 40),
    button_url: /^https?:\/\//i.test(url) ? url : "",
    city: cityKey(text(w.city, 80)),
    who: cleanWho(w.who),
    countries: Array.isArray(w.countries) ? [...new Set(w.countries.filter((c) => typeof c === "string" && /^[A-Z]{2}$/.test(c)))].slice(0, 250) : [],
    fans: Array.isArray(w.fans) ? [...new Set(w.fans.filter((f) => typeof f === "string" && UUID.test(f)))].slice(0, 200) : [],
  };
}

type To = Pick<EmailWords, "city" | "who" | "countries" | "fans">;
const toAll = (w: To) => !w.city && !w.who && !w.countries.length && !w.fans.length;

// The fans an email is for: people picked by name, or else by country, city and
// what they said in a survey. RLS: their own only, whatever ids are asked for.
async function audience({ city, who, countries, fans: picked }: To) {
  const [fans, rows] = await Promise.all([listMyFans(), who && !picked.length ? surveyAnswers(who.survey) : []]);
  if (picked.length) return fans.filter((f) => picked.includes(f.id));
  const said = new Map(rows.map((r) => [r.fanId, r.answers]));
  return fans.filter((f) => (!countries.length || (f.code && countries.includes(f.code))) && (!city || cityKey(f.city) === city) && fits(who, said.get(f.id) ?? null));
}

// How many people would get it, for the Send button.
export async function countFans(to: EmailWords): Promise<number> {
  return (await audience(tidy(to))).filter((f) => !f.unsubscribedAt && f.reachable).length;
}

// From one fan's details, it starts addressed to them.
export async function newEmail(form?: FormData): Promise<void> {
  const fan = String(form?.get("fan") ?? "");
  const { data, error } = await (await createClient()).from("emails").insert({ body: "Hi {name},\n\n", ...(UUID.test(fan) ? { fans: [fan] } : {}) }).select("id").single();
  if (error) throw new Error(`new email: ${error.code}`);
  redirect(`/emails/${data.id}`);
}

// A sent email's words, as a new draft.
export async function copyEmail(id: string): Promise<void> {
  const db = await createClient();
  const { data: from } = await db.from("emails").select("subject, body, button_label, button_url, city, who, countries, fans").eq("id", id).maybeSingle();
  if (!from) return;
  const { data, error } = await db.from("emails").insert(from).select("id").single();
  if (error) throw new Error(`copy email: ${error.code}`);
  redirect(`/emails/${data.id}`);
}

export async function saveEmail(id: string, words: EmailWords): Promise<Result> {
  if (!UUID.test(id)) return { ok: false, error: FAILED };
  const { data, error } = await (await createClient()).from("emails").update({ ...tidy(words), updated_at: new Date().toISOString() }).eq("id", id).select("id");
  if (error) return { ok: false, error: "That didn't save. Check your internet." };
  return data.length ? { ok: true } : { ok: false, error: "This email has already been sent. Refresh the page." };
}

export async function deleteEmail(id: string): Promise<void> {
  if (UUID.test(id)) await (await createClient()).from("emails").delete().eq("id", id);
  redirect("/emails");
}

// To the artist's own login address, and nobody else.
export async function sendTest(id: string, words: EmailWords): Promise<Result> {
  if (!canSend()) return { ok: false, error: OFF };
  const w = tidy(words);
  const { sender, loginEmail } = await mySender();
  if (!sender) return { ok: false, error: "First set who your emails are from, on the Emails page." };
  if (sender.paused_at) return { ok: false, error: "Your emails are paused." };
  const saved = await saveEmail(id, words);
  if (!saved.ok) return saved;
  const base = await builderBase();
  const unsubscribeUrl = `${base}/u/test`;
  const own = (text: string) => markSurveyLinks(text, base, "test=1"); // a test saves no answers
  const mail = renderMail({ subject: `Test: ${w.subject || "(no subject)"}`, body: own(w.body), buttonLabel: w.button_label, buttonUrl: own(w.button_url) }, { fromName: sender.from_name, replyTo: sender.reply_to, address: sender.address }, { name: null, unsubscribeUrl });
  const problem = await sendDirect({ ...mail, id: randomUUID(), to: loginEmail, fromName: sender.from_name, fromEmail: sender.inbox ?? undefined, replyTo: sender.reply_to, unsubscribeUrl });
  return problem ? { ok: false, error: problem } : { ok: true, message: `Sent to ${loginEmail}. Check how it looks on your phone.` };
}

const REASONS: Record<string, string> = {
  "already sent": "This email has already been sent.",
  "no sender": "First set who your emails are from, on the Emails page.",
  "sending paused": "Your emails are paused, so this wasn't sent.",
  "nobody to send to": "There's nobody to send this to yet.",
  "empty email": "Add a subject and some words first.",
};

export async function sendEmail(id: string, words: EmailWords): Promise<Result> {
  if (!canSend()) return { ok: false, error: OFF };
  const w = tidy(words);
  const wrong = whatsWrong({ subject: w.subject, body: w.body, buttonLabel: w.button_label, buttonUrl: w.button_url });
  if (wrong) return { ok: false, error: wrong };
  if (w.who) {
    const survey = await mySurvey(w.who.survey);
    const gone = whoProblem(w.who, survey ? [asked(survey)] : []);
    if (gone) return { ok: false, error: gone };
  }
  const saved = await saveEmail(id, words);
  if (!saved.ok) return saved;
  const ids = toAll(w) ? null : (await audience(w)).map((f) => f.id);
  const { data, error } = await (await createClient()).rpc("send_email", { p_email_id: id, p_fans: ids });
  if (error) return { ok: false, error: REASONS[error.message] ?? FAILED };
  mailLog("queued", { email: id, fans: data });
  const base = await builderBase();
  after(() => runQueue(base));
  refresh();
  return { ok: true };
}

export async function gotNote(id: string): Promise<void> {
  if (UUID.test(id)) await (await createClient()).rpc("read_email_feedback", { p_id: id });
  refresh();
}

export async function stopEmail(id: string): Promise<void> {
  if (UUID.test(id)) await (await createClient()).rpc("stop_email", { p_email_id: id });
  refresh();
}
