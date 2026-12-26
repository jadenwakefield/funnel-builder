import "server-only";
import { io } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { cleanAnswers, cleanQuestions, isId, surveyUrl, whatsWrong, type Answer, type Survey } from "./survey";

// The signed-in artist's surveys and what fans said (migration 0016). RLS: their own only.

export type SurveyRow = Survey & { id: string; version: number; closed: boolean; answers: number; updatedAt: string };
export type SurveyLink = { id: string; title: string; url: string };
const COLUMNS = "id, title, intro, questions, thanks, link_label, link_url, purpose, price, version, closed_at, updated_at, survey_answers(count)";

type Raw = Omit<Survey, "questions"> & { id: string; questions: unknown; version: number; closed_at: string | null; updated_at: string; survey_answers: { count: number }[] };
const tidy = ({ closed_at, updated_at, survey_answers, questions, ...r }: Raw): SurveyRow => ({ ...r, questions: cleanQuestions(questions), closed: closed_at !== null, updatedAt: updated_at, answers: survey_answers[0]?.count ?? 0 });

export async function mySurveys(): Promise<SurveyRow[]> {
  await io();
  const { data, error } = await (await createClient()).from("surveys").select(COLUMNS).order("created_at", { ascending: false }).limit(200);
  if (error) throw new Error(`surveys: ${error.code}`);
  return (data as unknown as Raw[]).map(tidy);
}

export async function mySurvey(id: string): Promise<SurveyRow | null> {
  await io();
  if (!isId(id)) return null;
  const { data, error } = await (await createClient()).from("surveys").select(COLUMNS).eq("id", id).maybeSingle();
  if (error) throw new Error(`survey: ${error.code}`);
  return data && tidy(data as unknown as Raw);
}

// The ones an email can link to: finished and still open.
export function linksTo(surveys: SurveyRow[], base: string): SurveyLink[] {
  return surveys.filter((s) => !s.closed && !whatsWrong(s)).map((s) => ({ id: s.id, title: s.title, url: surveyUrl(base, s.id) }));
}

export type FanAnswers = {
  id: string;
  fanId: string;
  email: string;
  name: string | null;
  city: string | null;
  at: string;
  answers: Answer[];
  decision: "yes" | "no" | null; // for an application
  reachable: boolean; // still on the list, and their address works
};

// Everyone who answered, newest first. Supabase gives at most 1000 rows a
// request. Throws if one fails, so a short list never passes for the whole one.
const PAGE = 1000;
export async function surveyAnswers(id: string): Promise<FanAnswers[]> {
  await io();
  if (!isId(id)) return [];
  const db = await createClient();
  const out: FanAnswers[] = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await db.from("survey_answers").select("id, fan_id, answers, answered_at, decision, fan_contacts(email, name, city, unsubscribed_at, email_status)").eq("survey_id", id).order("answered_at", { ascending: false }).order("id").range(from, from + PAGE - 1);
    if (error) throw new Error(`survey answers: ${error.code}`);
    for (const r of data) {
      const fan = r.fan_contacts as unknown as { email: string; name: string | null; city: string | null; unsubscribed_at: string | null; email_status: string } | null;
      out.push({
        id: r.id,
        fanId: r.fan_id,
        email: fan?.email ?? "",
        name: fan?.name ?? null,
        city: fan?.city ?? null,
        at: r.answered_at,
        answers: cleanAnswers(r.answers),
        decision: r.decision,
        reachable: !!fan && !fan.unsubscribed_at && fan.email_status === "ok",
      });
    }
    if (data.length < PAGE) return out;
  }
}
