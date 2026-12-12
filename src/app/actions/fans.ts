"use server";

import { createAdminClient } from "@/lib/supabase/admin";

export type UnsubState = { done?: boolean; error?: string };

// From the unsubscribe page. The token is the only key: it's in the link in
// every email, and it can do nothing but unsubscribe that one fan.
export async function unsubscribe(_prev: UnsubState, form: FormData): Promise<UnsubState> {
  const token = String(form.get("token") ?? "");
  if (!/^[0-9a-f-]{36}$/i.test(token)) return { error: "This link isn't right. Copy the whole link from the email." };
  const admin = createAdminClient();
  if (!admin) return { error: "Something went wrong. Try again soon." };
  const { data, error } = await admin.rpc("fan_unsubscribe", { p_token: token, p_confirm: true });
  if (error || !data) return { error: "This link isn't right. Copy the whole link from the email." };
  return { done: true };
}
