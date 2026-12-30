"use server";

import { createFunnel } from "@/app/actions/funnels";
import { builderBase } from "@/app/connections/origin";
import { pointAt, type Kit } from "@/editor/extras";
import { LONGEST_ABOUT, suitTo } from "@/lib/ai/write";
import { cleanParty } from "@/lib/events/event";
import { myRoot } from "@/lib/funnels";
import { cleanEmails } from "@/lib/mail/sequence";
import { funnelUrl } from "@/lib/site";
import { createClient } from "@/lib/supabase/server";
import { cleanQuestions, surveyUrl } from "@/lib/surveys/survey";

// Making a funnel from a starter: its words written to suit the artist if they
// told us about themself, then the pages with their survey, party and emails.

type Written = { ok: true; kit: Kit } | { ok: false; error: string };
type Made = { ok: true; id: string } | { ok: false; error: string };
const text = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "");

// `facts`: the artist's name and title, for the AI to know but not to keep.
export async function writeForMe(kit: Kit, about: string, facts: { artist?: string; title?: string }): Promise<Written> {
  const db = await createClient();
  const {
    data: { user },
  } = await db.auth.getUser();
  if (!user) return { ok: false, error: "You're signed out. Sign in again." };
  const told = text(about, LONGEST_ABOUT);
  await db.from("artist_about").upsert({ artist_id: user.id, about: told, updated_at: new Date().toISOString() });
  const lines = [text(facts?.artist, 80) && `Artist name: ${text(facts.artist, 80)}`, text(facts?.title, 100) && `This page is about: ${text(facts.title, 100)}`, told];
  return suitTo(user.id, kit, lines.filter(Boolean).join("\n"));
}

export async function makeFunnel(kit: Kit): Promise<Made> {
  const db = await createClient();
  const { survey, party, emails } = kit?.extras ?? {};
  const failed: Made = { ok: false, error: "Couldn't make it. Check your connection and try again." };
  let surveyId: string | undefined;
  let partyId: string | undefined;
  // If a later part doesn't work, take back only what this press made.
  const undo = async (funnel?: string) => {
    if (funnel) await db.from("funnels").delete().eq("id", funnel);
    if (surveyId) await db.from("surveys").delete().eq("id", surveyId);
    if (partyId) await db.from("events").delete().eq("id", partyId);
  };

  if (survey) {
    const { data, error } = await db
      .from("surveys")
      .insert({
        title: text(survey.title, 100),
        intro: text(survey.intro, 1000),
        questions: cleanQuestions(survey.questions),
        thanks: text(survey.thanks, 1000),
        purpose: survey.purpose === "application" ? "application" : "survey",
        price: text(survey.price, 60),
      })
      .select("id")
      .single();
    if (error) return failed;
    surveyId = data.id;
  }
  if (party) {
    const { data, error } = await db.from("events").insert(cleanParty(party)).select("id").single();
    if (error) {
      await undo();
      return failed;
    }
    partyId = data.id;
  }

  const made = await createFunnel(pointAt(kit.funnel, { survey: surveyId, party: partyId }));
  if (!made.ok) {
    await undo();
    return made;
  }
  if (emails?.length) {
    // The address may have changed to one that was free.
    const { data: f } = await db.from("funnels").select("slug").eq("id", made.id).single();
    const base = await builderBase();
    const url = funnelUrl(await myRoot(), f?.slug ?? "");
    const pages = url.startsWith("/") ? base + url : url;
    const draft = cleanEmails(pointAt(emails, { survey: surveyId, surveyUrl: surveyId && surveyUrl(base, surveyId), pages }));
    const { error } = f && draft ? await db.rpc("email_sequence_save", { p_funnel_id: made.id, p_emails: draft, p_version: 0 }) : { error: true };
    if (error) {
      await undo(made.id);
      return failed;
    }
  }
  return made;
}
