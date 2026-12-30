import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import { addProspect, notionConfig } from "./prospects";

// Sends the musicians who aren't in Notion yet (migration 0023). Called right
// after one joins, and by the 5-minute timer for any that didn't go.

const log = (event: string, more: Record<string, unknown> = {}) => console.log(JSON.stringify({ scope: "notion", event, ...more })); // never fans or the token

const inMinutes = (n: number) => new Date(Date.now() + n * 60_000).toISOString();

export async function runProspects(budgetMs = 15_000): Promise<number> {
  const notion = notionConfig(process.env);
  const db = createAdminClient();
  if (!notion || !db) return 0;
  const stopAt = Date.now() + budgetMs;
  const free = () => `notion_wait.is.null,notion_wait.lt.${new Date().toISOString()}`;
  const { data, error } = await db
    .from("fan_contacts")
    .select("id, email, name, city, music_from, makes_music_at, funnel_joins(makes_music, funnels(name))")
    .eq("artist_id", notion.artist)
    .not("makes_music_at", "is", null)
    .is("notion_at", null)
    .is("unsubscribed_at", null)
    .or(free())
    .order("makes_music_at")
    .limit(20);
  if (error) {
    if (error.code !== "42703") log("read_failed", { code: error.code }); // 42703: before update 0023
    return 0;
  }
  let sent = 0;
  for (const f of data) {
    if (Date.now() > stopAt) break;
    // Held for 5 minutes, so the timer and a new fan can't both send the same one.
    const held = await db.from("fan_contacts").update({ notion_wait: inMinutes(5) }).eq("id", f.id).is("notion_at", null).or(free()).select("id");
    if (!held.data?.length) continue;
    const joins = f.funnel_joins as unknown as { makes_music: boolean; funnels: { name: string } | null }[];
    try {
      const did = await addProspect(notion, { email: f.email, name: f.name, city: f.city, from: f.music_from, at: f.makes_music_at, funnel: joins.find((j) => j.makes_music)?.funnels?.name ?? null });
      const saved = await db.from("fan_contacts").update({ notion_at: new Date().toISOString(), notion_wait: null }).eq("id", f.id);
      log(did, { code: saved.error?.code });
      sent++;
    } catch (e) {
      log("held_back", { problem: (e as Error).message }); // they stay marked here, and go again in 5 minutes
      break;
    }
  }
  return sent;
}
