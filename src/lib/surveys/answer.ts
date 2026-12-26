import "server-only";
import { after } from "next/server";
import { canSend, inboxDomain, sendDirect } from "@/lib/mail/run";
import { renderMail } from "@/lib/mail/render";
import { createAdminClient } from "@/lib/supabase/admin";
import type { Theme } from "@/lib/types";
import { checkAnswers, cleanQuestions, isId, type Sent } from "./survey";

// Opening and answering a survey, from an email (/s/...) or a funnel page
// (/api/fan). The fan's key is the only thing that says who they are, and it can
// do nothing here but answer (migration 0018). Nothing a fan says is ever logged.

export type Opened = {
  title: string;
  intro: string;
  questions: unknown;
  thanks: string;
  link_label: string;
  link_url: string;
  purpose: "survey" | "application";
  price: string;
  closed: boolean;
  fan: boolean;
  answered: boolean;
  decided: boolean;
  artist: string | null;
  theme: Partial<Theme> | null;
};

const FAILED = "That didn't send. Check your internet and try again.";
const CLOSED = "This has finished, so your answers weren't saved.";
const DECIDED = "You've already had a reply to this one, so it can't be changed now.";

export async function openSurvey(id: unknown, key: unknown): Promise<{ survey: Opened | null; failed: boolean }> {
  const admin = createAdminClient();
  if (!isId(id) || !admin) return { survey: null, failed: !admin };
  const { data, error } = await admin.rpc("survey_open", { p_survey: id, p_message: isId(key) ? key : null });
  return { survey: data as Opened | null, failed: !!error };
}

export async function takeAnswers(id: unknown, key: unknown, given: unknown, base: string): Promise<Sent> {
  const admin = createAdminClient();
  if (!isId(id) || !isId(key) || !admin) return { ok: false, error: FAILED };
  const { survey, failed } = await openSurvey(id, key);
  if (failed) return { ok: false, error: FAILED };
  if (!survey || survey.closed) return { ok: false, error: CLOSED };
  if (survey.decided) return { ok: false, error: DECIDED };
  const checked = checkAnswers(cleanQuestions(survey.questions), given);
  if ("error" in checked) return { ok: false, error: checked.error };
  const saved = await admin.rpc("survey_answer", { p_survey: id, p_message: key, p_answers: checked.answers, p_city: checked.city });
  if (saved.error) return { ok: false, error: FAILED };
  if (saved.data === "saved") {
    if (survey.purpose === "application" && !survey.answered) after(() => tellArtist(id, survey.title, base));
    return { ok: true };
  }
  return { ok: false, error: saved.data === "closed" ? CLOSED : saved.data === "decided" ? DECIDED : "This link has stopped working, so your answers weren't saved." };
}

// Somebody applied: the artist gets an email with a button to read it. What the
// fan wrote stays in the builder.
async function tellArtist(id: string, title: string, base: string) {
  const admin = createAdminClient();
  if (!admin || !canSend()) return;
  const { data } = await admin.from("surveys").select("artist_id").eq("id", id).maybeSingle();
  const { data: to } = data ? await admin.from("email_accounts").select("from_name, reply_to, address").eq("artist_id", data.artist_id).maybeSingle() : { data: null };
  if (!data || !to?.reply_to) return;
  // With an inbox, notices from the builder go to the email they sign in with.
  const sendTo = inboxDomain() ? ((await admin.auth.admin.getUserById(data.artist_id)).data.user?.email ?? to.reply_to) : to.reply_to;
  const mail = renderMail(
    { subject: `Someone applied: ${title}`.slice(0, 150), body: "You have a new application.\n\nRead what they said, then press Yes or No. They get your answer by email.", buttonLabel: "Read it", buttonUrl: `${base}/surveys/${id}/answers` },
    { fromName: to.from_name, replyTo: to.reply_to, address: to.address },
    { name: null, unsubscribeUrl: "" },
    "You're getting this because somebody applied through your funnel builder.",
  );
  await sendDirect({ ...mail, id: crypto.randomUUID(), to: sendTo, fromName: "Funnel Builder", replyTo: sendTo, unsubscribeUrl: null });
}
