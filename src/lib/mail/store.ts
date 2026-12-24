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

export type EmailWords = { subject: string; body: string; button_label: string; button_url: string; city: string };
export type EmailRow = EmailWords & { id: string; status: "draft" | "sending" | "sent" | "stopped"; total: number; sent_at: string | null; updated_at: string };
const EMAIL_COLUMNS = "id, subject, body, button_label, button_url, city, status, total, sent_at, updated_at";

export async function myEmails(): Promise<EmailRow[]> {
  await io();
  const { data, error } = await (await createClient()).from("emails").select(EMAIL_COLUMNS).order("created_at", { ascending: false }).limit(200);
  if (error) throw new Error(`emails: ${error.code}`);
  return data as EmailRow[];
}

export async function myEmail(id: string): Promise<EmailRow | null> {
  await io();
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
  const { data, error } = await (await createClient()).from("emails").select(EMAIL_COLUMNS).eq("id", id).maybeSingle();
  if (error) throw new Error(`email: ${error.code}`);
  return data as EmailRow | null;
}

export type NoteRow = { id: string; email_id: string | null; body: string; read_at: string | null };

// Notes left from the admin page: about one email, or every unread one.
export async function myNotes(emailId?: string): Promise<NoteRow[]> {
  await io();
  const q = (await createClient()).from("email_feedback").select("id, email_id, body, read_at").order("created_at", { ascending: false }).limit(50);
  const { data, error } = await (emailId ? q.eq("email_id", emailId) : q.is("read_at", null));
  if (error) throw new Error(`notes: ${error.code}`);
  return data;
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
