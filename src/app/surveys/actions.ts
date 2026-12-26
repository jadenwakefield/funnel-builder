"use server";

import { refresh } from "next/cache";
import { redirect } from "next/navigation";
import { builderBase } from "@/app/connections/origin";
import { after } from "next/server";
import { whatsWrong as mailProblem } from "@/lib/mail/render";
import { canSend, runQueue } from "@/lib/mail/run";
import { mySender } from "@/lib/mail/store";
import { createClient } from "@/lib/supabase/server";
import { mySurvey } from "@/lib/surveys/store";
import { application, blankSurvey, cleanQuestions, isId, starter, surveyEmail, surveyUrl, whatsWrong, type Reply, type Survey } from "@/lib/surveys/survey";

// The Surveys pages' buttons. The artist comes from the session, and the
// database only lets them touch their own surveys (migration 0016).

export type Saved = { ok: true; version: number } | { ok: false; error: string };
export type Drafted = { ok: true; email: string } | { ok: false; error: string };

const text = (v: unknown, max: number) => (typeof v === "string" ? v.slice(0, max) : "");

function tidy(s: Survey): Survey {
  const url = text(s.link_url, 2000).trim();
  return {
    title: text(s.title, 100),
    intro: text(s.intro, 1000),
    questions: cleanQuestions(s.questions),
    thanks: text(s.thanks, 1000),
    link_label: text(s.link_label, 40),
    link_url: /^https?:\/\//i.test(url) ? url : "",
    price: text(s.price, 60),
  };
}

export async function newSurvey(kind: "ready" | "blank" | "song" | "show"): Promise<void> {
  const start = kind === "ready" ? starter() : kind === "song" || kind === "show" ? application(kind) : blankSurvey();
  const { data, error } = await (await createClient()).from("surveys").insert(start).select("id").single();
  if (error) throw new Error(`new survey: ${error.code}`);
  redirect(`/surveys/${data.id}`);
}

// `version` is the one the artist was looking at, so two open tabs can't undo each other.
export async function saveSurvey(id: string, survey: Survey, version: number): Promise<Saved> {
  if (!isId(id) || !Number.isInteger(version) || !survey) return { ok: false, error: "That didn't save. Refresh the page." };
  const { data, error } = await (await createClient())
    .from("surveys")
    .update({ ...tidy(survey), version: version + 1, updated_at: new Date().toISOString() })
    .eq("id", id)
    .eq("version", version)
    .select("version");
  if (error) return { ok: false, error: "That didn't save. Check your internet." };
  return data.length ? { ok: true, version: data[0].version } : { ok: false, error: "This survey was changed in another tab. Refresh this page to see the newest one." };
}

// An email draft with a button to the survey. Nothing is sent from here.
export async function emailSurvey(id: string): Promise<Drafted> {
  const [survey, { sender }] = await Promise.all([mySurvey(id), mySender()]);
  if (!survey) return { ok: false, error: "That survey isn't here any more. Refresh the page." };
  if (survey.closed) return { ok: false, error: "This survey is closed. Open it again first." };
  const wrong = whatsWrong(survey);
  if (wrong) return { ok: false, error: wrong };
  const { data, error } = await (await createClient()).from("emails").insert(surveyEmail(survey, surveyUrl(await builderBase(), id), sender?.from_name ?? "")).select("id").single();
  return error ? { ok: false, error: "That didn't work. Try again." } : { ok: true, email: data.id };
}

const REASONS: Record<string, string> = {
  "not found": "That application isn't here any more. Refresh the page.",
  "already decided": "You've already answered this one. Refresh the page.",
  "no sender": "First set who your emails are from, on the Emails page.",
  "sending paused": "Your emails are paused, so this wasn't sent.",
  "fan left": "They've left your email list, so this wasn't sent. Refresh the page to see their address.",
};

// Yes or no to an application, with the email that tells them. The two happen
// together in the database, so nobody is left without an answer.
export async function decide(id: string, yes: boolean, mail: Reply): Promise<{ ok: true } | { ok: false; error: string }> {
  if (!isId(id) || !mail) return { ok: false, error: REASONS["not found"] };
  if (!canSend()) return { ok: false, error: "Emails aren't switched on for this builder yet." };
  const m = { subject: text(mail.subject, 150), body: text(mail.body, 20000), buttonLabel: yes ? text(mail.button_label, 40).trim() : "", buttonUrl: yes ? text(mail.button_url, 2000).trim() : "" };
  if (m.buttonLabel && !m.buttonUrl) return { ok: false, error: "Add your booking link, so they can pick a time. Or clear the button's words and put the next step in your email." };
  const wrong = mailProblem(m);
  if (wrong) return { ok: false, error: wrong };
  const { error } = await (await createClient()).rpc("application_decide", { p_answer: id, p_yes: yes === true, p_subject: m.subject, p_body: m.body, p_label: m.buttonLabel, p_url: m.buttonUrl });
  if (error) return { ok: false, error: REASONS[error.message] ?? "That didn't work. Try again." };
  const base = await builderBase();
  after(() => runQueue(base));
  refresh();
  return { ok: true };
}

export async function setClosed(id: string, closed: boolean): Promise<void> {
  if (isId(id)) {
    const { error } = await (await createClient()).from("surveys").update({ closed_at: closed ? new Date().toISOString() : null }).eq("id", id);
    if (error) throw new Error(`close survey: ${error.code}`);
  }
  refresh();
}

export async function deleteSurvey(id: string): Promise<void> {
  if (isId(id)) {
    const { error } = await (await createClient()).from("surveys").delete().eq("id", id);
    if (error) throw new Error(`delete survey: ${error.code}`);
  }
  redirect("/surveys");
}
