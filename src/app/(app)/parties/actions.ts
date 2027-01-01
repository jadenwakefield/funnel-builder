"use server";

import { refresh } from "next/cache";
import { after } from "next/server";
import { redirect } from "next/navigation";
import { builderBase } from "@/app/connections/origin";
import { cleanParty, goodZone, partyProblems, type Party } from "@/lib/events/event";
import { queueReplay } from "@/lib/events/run";
import { myParty } from "@/lib/events/store";
import { canSend, runQueue } from "@/lib/mail/run";
import { mySender } from "@/lib/mail/store";
import { createClient } from "@/lib/supabase/server";
import { isId } from "@/lib/surveys/survey";

// The Parties pages' buttons. The artist comes from the session, and the
// database only lets them touch their own (migration 0018).

export type Saved = { ok: true; version: number } | { ok: false; error: string };
export type Sending = { ok: true; message: string } | { ok: false; error: string };

export async function newParty(zone: string): Promise<void> {
  const { data, error } = await (await createClient()).from("events").insert({ zone: goodZone(zone) }).select("id").single();
  if (error) throw new Error(`new party: ${error.code}`);
  redirect(`/parties/${data.id}`);
}

// `version` is the one the artist was looking at, so two open tabs can't undo each other.
export async function saveParty(id: string, party: Party, version: number): Promise<Saved> {
  if (!isId(id) || !Number.isInteger(version) || !party) return { ok: false, error: "That didn't save. Refresh the page." };
  const { data, error } = await (await createClient())
    .from("events")
    .update({ ...cleanParty(party), version: version + 1, updated_at: new Date().toISOString() })
    .eq("id", id)
    .eq("version", version)
    .select("version");
  if (error) return { ok: false, error: "That didn't save. Check your internet." };
  return data.length ? { ok: true, version: data[0].version } : { ok: false, error: "This was changed in another tab. Refresh this page to see the newest one." };
}

export async function setPartyClosed(id: string, closed: boolean): Promise<void> {
  if (isId(id)) {
    const { error } = await (await createClient()).from("events").update({ closed_at: closed ? new Date().toISOString() : null }).eq("id", id);
    if (error) throw new Error(`close party: ${error.code}`);
  }
  refresh();
}

export async function deleteParty(id: string): Promise<void> {
  if (isId(id)) {
    const { error } = await (await createClient()).from("events").delete().eq("id", id);
    if (error) throw new Error(`delete party: ${error.code}`);
  }
  redirect("/parties");
}

// To the people who saved a spot and didn't make it. Nobody gets it twice.
export async function sendReplay(id: string): Promise<Sending> {
  const [party, { sender }] = await Promise.all([myParty(id), mySender()]); // myParty: only their own
  if (!party) return { ok: false, error: "That party isn't here any more. Refresh the page." };
  if (!canSend()) return { ok: false, error: "Emails aren't switched on for this builder yet." };
  if (!sender) return { ok: false, error: "First set who your emails are from, on the Emails page." };
  if (sender.paused_at) return { ok: false, error: "Your emails are paused, so this wasn't sent." };
  if (!party.replay_url) return { ok: false, error: "Add the replay link first." };
  const wrong = partyProblems(party)[0];
  if (wrong) return { ok: false, error: wrong };
  const base = await builderBase();
  const sent = await queueReplay(id, base);
  if (sent) after(() => runQueue(base));
  refresh();
  return { ok: true, message: sent ? `Sending the replay to ${sent.toLocaleString("en-AU")} ${sent === 1 ? "fan" : "fans"}.` : "Everyone who missed it already has the replay." };
}
