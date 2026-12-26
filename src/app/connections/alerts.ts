"use server";

import { randomBytes } from "node:crypto";
import { revalidatePath } from "next/cache";
import { alertLog } from "@/lib/alerts/run";
import { alertMessage, hashCode, telegram, telegramConfig, webhookSecret } from "@/lib/alerts/telegram";
import { APP_URL } from "@/lib/site";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

// The Phone alerts buttons on the Connections page. The artist always comes
// from the session, never from the form.

export type PhoneState = { link?: string; ok?: string; error?: string };

const TRY_AGAIN = "Telegram didn't answer. Try again in a minute.";

async function myId(): Promise<string | null> {
  const {
    data: { user },
  } = await (await createClient()).auth.getUser();
  return user?.id ?? null;
}

// Makes the link that opens the bot in Telegram with this artist's one-time code.
export async function startPhone(): Promise<PhoneState> {
  const id = await myId();
  if (!id) return { error: "Sign in again first." };
  const config = telegramConfig(process.env);
  const db = createAdminClient();
  if (!config || !db) return { error: "Phone alerts aren't set up on this builder yet." };

  const bot = await telegram(config, "getMe");
  const username = bot.ok ? (bot.result as { username?: string }).username : undefined;
  if (!username) {
    alertLog("bot_failed", { problem: bot.ok ? "no username" : bot.problem });
    return { error: TRY_AGAIN };
  }
  // Tells Telegram where to send what people write to the bot. Doing it every
  // time means there's no setup step to forget, and it changes nothing if it's right.
  if (APP_URL) {
    const hook = await telegram(config, "setWebhook", { url: `${APP_URL}/api/telegram`, secret_token: webhookSecret(config.token), allowed_updates: ["message"] });
    if (!hook.ok) {
      alertLog("webhook_failed", { problem: hook.problem });
      return { error: TRY_AGAIN };
    }
  }
  const code = randomBytes(24).toString("base64url");
  const { error } = await db.rpc("phone_alert_code", { p_artist: id, p_hash: hashCode(code) });
  if (error) {
    alertLog("code_failed", { code: error.code });
    return { error: "That didn't save. Try again." };
  }
  return { link: `https://t.me/${username}?start=${code}` };
}

export async function testPhone(): Promise<PhoneState> {
  const id = await myId();
  if (!id) return { error: "Sign in again first." };
  const config = telegramConfig(process.env);
  const db = createAdminClient();
  if (!config || !db) return { error: "Phone alerts aren't set up on this builder yet." };
  const { data } = await db.from("phone_alerts").select("chat_id").eq("artist_id", id).maybeSingle();
  if (!data?.chat_id) return { error: "Your phone isn't connected any more. Refresh the page." };
  const r = await telegram(config, "sendMessage", alertMessage(data.chat_id, "This is a test. New fans will show up here like this.", APP_URL));
  if (r.ok) return { ok: "Sent. Check Telegram on your phone." };
  alertLog("test_failed", { problem: r.problem });
  return { error: r.gone ? "Telegram says the bot is blocked on your phone. Unblock it there, or disconnect and connect again." : TRY_AGAIN };
}

export async function stopPhone(): Promise<PhoneState> {
  const id = await myId();
  if (!id) return { error: "Sign in again first." };
  const { error } = (await createAdminClient()?.rpc("phone_alert_off", { p_artist: id, p_chat: null })) ?? { error: true };
  if (error) return { error: "That didn't work. Try again." };
  revalidatePath("/connections");
  return {};
}
