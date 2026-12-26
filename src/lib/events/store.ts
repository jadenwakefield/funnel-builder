import "server-only";
import { io } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { isId } from "@/lib/surveys/survey";
import { cleanParty, type Party } from "./event";

// The signed-in artist's listening parties and who's coming (migration 0018). RLS: their own only.

export type PartyRow = Party & { id: string; version: number; closed: boolean; saved: number };
export type Guest = { id: string; name: string | null; email: string; savedAt: string; cameAt: string | null; reachable: boolean };

const COLUMNS = "id, title, about, starts_at, zone, minutes, watch_url, replay_url, emails, version, closed_at, event_fans(count)";
type Raw = Record<string, unknown> & { id: string; version: number; closed_at: string | null; event_fans: { count: number }[] };
const tidy = (r: Raw): PartyRow => ({ ...cleanParty(r), id: r.id, version: r.version, closed: r.closed_at !== null, saved: r.event_fans[0]?.count ?? 0 });

export async function myParties(): Promise<PartyRow[]> {
  await io();
  const { data, error } = await (await createClient()).from("events").select(COLUMNS).order("created_at", { ascending: false }).limit(200);
  if (error) throw new Error(`parties: ${error.code}`);
  return (data as unknown as Raw[]).map(tidy);
}

export async function myParty(id: string): Promise<PartyRow | null> {
  await io();
  if (!isId(id)) return null;
  const { data, error } = await (await createClient()).from("events").select(COLUMNS).eq("id", id).maybeSingle();
  if (error) throw new Error(`party: ${error.code}`);
  return data && tidy(data as unknown as Raw);
}

// Everyone who saved a spot. Supabase gives at most 1000 rows a request.
const PAGE = 1000;
export async function partyGuests(id: string): Promise<Guest[]> {
  await io();
  if (!isId(id)) return [];
  const db = await createClient();
  const out: Guest[] = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await db.from("event_fans").select("fan_id, saved_at, came_at, fan_contacts(email, name, unsubscribed_at, email_status)").eq("event_id", id).order("saved_at", { ascending: false }).order("fan_id").range(from, from + PAGE - 1);
    if (error) throw new Error(`party guests: ${error.code}`);
    for (const r of data) {
      const fan = r.fan_contacts as unknown as { email: string; name: string | null; unsubscribed_at: string | null; email_status: string } | null;
      if (fan) out.push({ id: r.fan_id, name: fan.name, email: fan.email, savedAt: r.saved_at, cameAt: r.came_at, reachable: !fan.unsubscribed_at && fan.email_status === "ok" });
    }
    if (data.length < PAGE) return out;
  }
}
