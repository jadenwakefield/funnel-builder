import "server-only";
import { randomUUID } from "node:crypto";
import { io } from "next/cache";
import { notFound } from "next/navigation";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { renderMail } from "./render";
import { mailLog, sendDirect } from "./run";
import type { SequenceEmail } from "./sequence";

// The admin pages' data (migration 0014). Everything here reads across artists
// with the service key, so every page and button calls requireAdmin() first.

function db() {
  const c = createAdminClient();
  if (!c) throw new Error("SUPABASE_SERVICE_ROLE_KEY is missing");
  return c;
}

export async function isAdmin(): Promise<boolean> {
  await io();
  const {
    data: { user },
  } = await (await createClient()).auth.getUser();
  if (!user) return false;
  const { data } = await db().from("app_admins").select("user_id").eq("user_id", user.id).maybeSingle();
  return !!data;
}

// Anyone else sees "not found", as if the page didn't exist.
export async function requireAdmin(): Promise<void> {
  if (!(await isAdmin())) notFound();
}

export type AdminArtist = {
  artist_id: string;
  from_name: string;
  reply_to: string;
  paused_at: string | null;
  paused_by: "auto" | "admin" | null;
  pause_reason: string | null;
  today: number;
  month: number;
  last_30: number;
  bounced: number;
  complained: number;
  unsubscribed: number;
  waiting: number;
  last_sent_at: string | null;
};

export async function adminArtists(): Promise<AdminArtist[]> {
  const { data, error } = await db().rpc("email_admin_artists");
  if (error) throw new Error(`admin artists: ${error.code}`);
  return data as AdminArtist[];
}

export type AdminEmail = {
  email_id: string | null;
  kind: "welcome" | "broadcast" | "sequence";
  status: string;
  subject: string;
  body: string;
  button_label: string;
  button_url: string;
  city: string;
  first_at: string;
  last_at: string;
  total: number;
  sent: number;
  bounced: number;
  complained: number;
  unsubscribed: number;
  song_title: string;
  song_url: string;
  gift_url: string;
  step_id: string | null; // from an email sequence
  funnel_name: string | null;
};
export type AdminSequence = { funnel_id: string; funnel_name: string; status: "on" | "paused"; part_way: number; finished: number; emails: SequenceEmail[] | null };
export type Note = { id: string; email_id: string | null; body: string; created_at: string; read_at: string | null };

export async function adminEmails(artistId: string): Promise<{ emails: AdminEmail[]; sequences: AdminSequence[]; notes: Note[] }> {
  const [emails, sequences, notes] = await Promise.all([
    db().rpc("email_admin_sent", { p_artist: artistId }),
    db().rpc("email_admin_sequences", { p_artist: artistId }),
    db().from("email_feedback").select("id, email_id, body, created_at, read_at").eq("artist_id", artistId).order("created_at", { ascending: false }).limit(200),
  ]);
  const error = emails.error ?? sequences.error ?? notes.error;
  if (error) throw new Error(`admin emails: ${error.code}`);
  return { emails: emails.data as AdminEmail[], sequences: sequences.data as AdminSequence[], notes: notes.data as Note[] };
}

export async function pauseArtist(artistId: string, reason: string): Promise<boolean> {
  const { data, error } = await db().from("email_accounts").update({ paused_at: new Date().toISOString(), paused_by: "admin", pause_reason: reason || null }).eq("artist_id", artistId).select("artist_id");
  return !error && data.length > 0;
}

// Waiting emails carry on, and their old results stop counting against them.
export async function restartArtist(artistId: string): Promise<boolean> {
  const { data, error } = await db().from("email_accounts").update({ paused_at: null, paused_by: null, pause_reason: null, resumed_at: new Date().toISOString() }).eq("artist_id", artistId).select("artist_id");
  return !error && data.length > 0;
}

export async function leaveNote(artistId: string, emailId: string | null, body: string): Promise<boolean> {
  if (emailId) {
    const { data } = await db().from("emails").select("id").eq("id", emailId).eq("artist_id", artistId).maybeSingle();
    if (!data) return false;
  }
  const { error } = await db().from("email_feedback").insert({ artist_id: artistId, email_id: emailId, body });
  return !error;
}

// The automatic pause just stopped someone: email every admin.
export async function tellAdmins(artistId: string, base: string): Promise<void> {
  const [{ data: who }, { data: admins }] = await Promise.all([
    db().from("email_accounts").select("from_name, reply_to, pause_reason").eq("artist_id", artistId).maybeSingle(),
    db().from("app_admins").select("user_id"),
  ]);
  if (!who) return;
  for (const a of admins ?? []) {
    const { data } = await db().auth.admin.getUserById(a.user_id);
    const to = data.user?.email;
    if (!to) continue;
    const mail = renderMail(
      {
        subject: `${who.from_name}'s emails are paused`,
        body: `${who.from_name}'s emails were paused automatically.\n\nWhy: ${who.pause_reason}.\n\nEveryone else is still sending. Read what they sent, then restart them or leave them paused.`,
        buttonLabel: "Read their emails",
        buttonUrl: `${base}/admin/${artistId}`,
      },
      { fromName: "Funnel Builder", replyTo: to },
      { name: null, unsubscribeUrl: `${base}/admin` },
      "You're getting this because you're an admin.",
    );
    const problem = await sendDirect({ ...mail, id: randomUUID(), to, fromName: "Funnel Builder", replyTo: to, unsubscribeUrl: null });
    if (problem) mailLog("alert_failed", { artist: artistId });
  }
}
