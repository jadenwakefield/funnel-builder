import "server-only";
import type { Offer } from "@/unlock/flow";
import { createAdminClient } from "@/lib/supabase/admin";
import { canSend, mailBase, mailLog, runQueue } from "./run";
import { WELCOME_PLAIN } from "./welcome";

// The welcome email for a fan who joined on a song page. Runs after the page
// has answered, so it never holds a fan up.

export async function welcomeSongFan(fan: { artistId: string; email: string; song: string; gift: Offer | null }, request: Request): Promise<void> {
  const db = createAdminClient();
  if (!db || !canSend()) return;
  const { data } = await db.from("fan_contacts").select("unsubscribe_token").eq("artist_id", fan.artistId).eq("email", fan.email).maybeSingle();
  if (!data) return;
  const url = fan.gift?.download_url ?? "";
  const { data: queued, error } = await db.rpc("email_welcome", {
    p_token: data.unsubscribe_token,
    p_subject: (url ? `Your free gift: ${fan.gift!.name}` : WELCOME_PLAIN.subject).slice(0, 150),
    p_body: url ? `Hi {name},\n\nThanks for listening to ${fan.song}. Here's your free gift, so you'll always have it.` : `Hi {name},\n\nThanks for listening to ${fan.song}. You'll be the first to hear when there's something new.`,
    p_button_label: url ? "Open your gift" : "",
    p_button_url: url,
  });
  if (error) mailLog("welcome_failed", { code: error.code });
  else if (queued) await runQueue(mailBase(request));
}
