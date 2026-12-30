"use server";

import { partyProblems } from "@/lib/events/event";
import { myParties } from "@/lib/events/store";
import { domains } from "@/lib/domains/run";
import { canSend, inboxDomain } from "@/lib/mail/run";
import { mySender } from "@/lib/mail/store";
import { createClient } from "@/lib/supabase/server";
import { mySurveys } from "@/lib/surveys/store";
import { whatsWrong } from "@/lib/surveys/survey";
import type { Own } from "@/lib/checks";

// The artist's surveys and listening parties, for picking one in a block and for
// "Before you go live". RLS: their own only. A party can take sign-ups before its
// watch link is ready, so that isn't a problem here.
export async function myOwn(): Promise<Own> {
  const [surveys, parties, { sender, loginEmail }, domain] = await Promise.all([mySurveys(), myParties(), mySender(), (await createClient()).from("artist_domains").select("connected_at").maybeSingle()]);
  return {
    offerDomain: !!domains() && !domain.error && !domain.data?.connected_at,
    needsSender: canSend() && !sender ? { loginEmail, inboxDomain: inboxDomain() } : null,
    surveys: surveys.map((s) => ({ id: s.id, name: s.title.trim() || "Survey with no name", problem: whatsWrong(s), closed: s.closed })),
    parties: parties.map((p) => ({ id: p.id, name: p.title.trim() || "Party with no name", problem: partyProblems({ ...p, watch_url: p.watch_url || "later" })[0] ?? null, closed: p.closed })),
  };
}
