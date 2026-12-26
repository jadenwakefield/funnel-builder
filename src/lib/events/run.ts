import "server-only";
import { canSend, mailLog } from "@/lib/mail/run";
import { createAdminClient } from "@/lib/supabase/admin";
import { isId } from "@/lib/surveys/survey";
import { cleanParty, partyMail, partyUrl, type PartyMail } from "./event";

// A listening party's emails. The database decides who each one is for and never
// queues the same one twice for a fan (event_mail in migration 0018).

async function queue(id: string, mail: PartyMail, key: string | null, base: string): Promise<number> {
  const db = createAdminClient();
  if (!db || !canSend()) return 0;
  const { data: row } = await db.from("events").select("title, about, starts_at, zone, minutes, watch_url, replay_url, emails").eq("id", id).maybeSingle();
  if (!row) return 0;
  const words = partyMail(cleanParty(row), mail);
  const { data, error } = await db.rpc("event_mail", { p_event: id, p_mail: mail, p_key: key, p_subject: words.subject, p_body: words.body, p_label: words.button_label, p_url: partyUrl(base, id) });
  if (error) mailLog("party_failed", { code: error.code, mail });
  return error ? 0 : (data as number);
}

// Every 5 minutes: the reminders that are due.
export async function queueReminders(base: string): Promise<number> {
  const db = createAdminClient();
  if (!db || !canSend()) return 0;
  const { data, error } = await db.rpc("event_due");
  if (error) {
    mailLog("party_due_failed", { code: error.code });
    return 0;
  }
  let total = 0;
  for (const d of data as { event_id: string; mail: PartyMail }[]) total += await queue(d.event_id, d.mail, null, base);
  return total;
}

// To everyone who saved a spot and missed it. The caller has checked whose party it is.
export const queueReplay = (id: string, base: string) => queue(id, "replay", null, base);

export type Saving = { saved: "saved" | "already" | "closed" | "no fan" | "failed"; mailed: boolean };

// Saves a fan's spot, and queues their "Spot saved" email the first time.
export async function saveSpotFor(id: unknown, key: unknown, base: string): Promise<Saving> {
  const db = createAdminClient();
  if (!isId(id) || !isId(key) || !db) return { saved: "failed", mailed: false };
  const { data, error } = await db.rpc("event_save", { p_event: id, p_key: key });
  if (error) return { saved: "failed", mailed: false };
  const saved = data as Saving["saved"];
  return { saved, mailed: saved === "saved" && (await queue(id, "saved", key, base)) > 0 };
}
