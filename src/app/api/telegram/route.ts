import { alertLog } from "@/lib/alerts/run";
import { fromTelegram, hashCode, readUpdate, telegramConfig } from "@/lib/alerts/telegram";
import { createAdminClient } from "@/lib/supabase/admin";

// What people write to the alerts bot (docs/ALERTS.md). "/start {code}" comes
// from the Connections page's link and connects that artist's phone. "/stop"
// disconnects it. The answer goes back in the response itself.
// A 500 makes Telegram try again.

export async function POST(request: Request) {
  const config = telegramConfig(process.env);
  const db = createAdminClient();
  if (!config || !db) return new Response("Not set up", { status: 503 });
  if (!fromTelegram(config.token, request.headers)) return new Response("No", { status: 401 });

  const m = readUpdate(await request.json().catch(() => null));
  if (!m) return new Response(null, { status: 200 });
  const say = (text: string) => Response.json({ method: "sendMessage", chat_id: m.chat, text });

  if (m.command === "start" && m.code) {
    const { data, error } = await db.rpc("phone_alert_connect", { p_hash: hashCode(m.code), p_chat: m.chat, p_name: m.name });
    if (error) {
      alertLog("connect_failed", { code: error.code });
      return new Response("Failed: retry", { status: 500 });
    }
    return say(data ? "You're connected. You'll get a message here each time a new fan joins.\n\nSend /stop to turn it off." : "That link is too old or has been used. Open Connections in your funnel builder and press Connect Telegram again.");
  }
  if (m.command === "stop") {
    const { data, error } = await db.rpc("phone_alert_off", { p_artist: null, p_chat: m.chat });
    if (error) {
      alertLog("stop_failed", { code: error.code });
      return new Response("Failed: retry", { status: 500 });
    }
    return say(data ? "Turned off. You can connect again any time from Connections in your funnel builder." : "There was nothing to turn off.");
  }
  return say("I send new-fan alerts. To connect, open Connections in your funnel builder and press Connect Telegram. Send /stop to turn alerts off.");
}
