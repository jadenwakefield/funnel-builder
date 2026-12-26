import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import { alertMessage, alertText, replyText, telegram, telegramConfig, type Alert } from "./telegram";

// Sends the new-fan alerts that are waiting (migration 0017). Called right after
// a fan joins, and by the 5-minute timer for anything that didn't go.

export function alertLog(event: string, more: Record<string, unknown> = {}) {
  console.log(JSON.stringify({ scope: "alerts", event, ...more })); // never fans, chats or the token
}

export async function runAlerts(base: string, budgetMs = 15_000): Promise<number> {
  const config = telegramConfig(process.env);
  const db = createAdminClient();
  if (!config || !db) return 0;
  const stopAt = Date.now() + budgetMs;
  let sent = 0;

  while (Date.now() < stopAt) {
    const { data, error } = await db.rpc("fan_alerts_claim");
    if (error) {
      alertLog("claim_failed", { code: error.code });
      break;
    }
    if (!data) break;
    if ((data as { wait?: boolean }).wait) {
      // That phone just had one. Wait, so fans who join together share a message.
      await new Promise((r) => setTimeout(r, 2500));
      continue;
    }
    const alert = data as Alert;
    const r = await telegram(config, "sendMessage", alertMessage(alert.chat, alertText(alert), base));
    if (r.ok) {
      const done = await db.rpc("fan_alerts_done", { p_fans: alert.ids });
      if (done.error) alertLog("save_failed", { code: done.error.code });
      sent++;
    } else if (r.gone) {
      const off = await db.rpc("phone_alert_off", { p_artist: null, p_chat: alert.chat });
      alertLog("phone_gone", { problem: r.problem, code: off.error?.code });
    } else {
      alertLog("held_back", { problem: r.problem }); // goes again in 5 minutes
      break;
    }
  }
  return sent;
}

// Somebody wrote to an artist's Inbox. If this one doesn't go, the Inbox still
// shows it, so it isn't tried again.
export async function tellReply(artist: string, thread: string, name: string | null, email: string, base: string): Promise<void> {
  const config = telegramConfig(process.env);
  const db = createAdminClient();
  if (!config || !db) return;
  const { data } = await db.from("phone_alerts").select("chat_id").eq("artist_id", artist).not("chat_id", "is", null).maybeSingle();
  if (!data) return;
  const r = await telegram(config, "sendMessage", alertMessage(data.chat_id, replyText(name, email), base, { text: "Read it", path: `/inbox/${thread}` }));
  if (!r.ok) alertLog("reply_not_sent", { problem: r.problem });
}
