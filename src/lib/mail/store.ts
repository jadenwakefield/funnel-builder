import "server-only";
import { io } from "next/cache";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";

// The signed-in artist's emails (migration 0012). RLS: their own only.

export type SenderRow = { from_name: string; reply_to: string; address: string; paused_at: string | null; pause_reason: string | null };

export async function mySender(): Promise<{ loginEmail: string; sender: SenderRow | null }> {
  await io();
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  const { data, error } = await supabase.from("email_accounts").select("from_name, reply_to, address, paused_at, pause_reason").maybeSingle();
  if (error) throw new Error(`sender: ${error.code}`);
  return { loginEmail: user.email ?? "", sender: data as SenderRow | null };
}

export type EmailStats = { waiting: number; sent: number; delivered: number; bounced: number; complained: number; unsubscribed: number; notSent: number };

// Keyed by email id. "welcome" is every welcome email together.
export async function myStats(): Promise<Map<string, EmailStats>> {
  await io();
  const { data, error } = await (await createClient()).rpc("email_stats");
  if (error) throw new Error(`email stats: ${error.code}`);
  type Row = { email_id: string | null; waiting: number; sent: number; delivered: number; bounced: number; complained: number; unsubscribed: number; not_sent: number };
  return new Map((data as Row[]).map(({ email_id, not_sent, ...r }) => [email_id ?? "welcome", { ...r, notSent: not_sent }]));
}
