import "server-only";
import { io } from "next/cache";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { cleanWho, type Who } from "@/lib/surveys/who";
import { inboxDomain } from "./run";
import { seenAs } from "./seen";
import { cleanEmails, type SequenceEmail } from "./sequence";

// The signed-in artist's emails (migration 0012). RLS: their own only.

// With an inbox, reply_to is their address on the builder, and `inbox` is the
// same thing. Without one, `inbox` is null. `seen` is the address fans see: the
// same again, or one on the artist's own web address.
export type SenderRow = { from_name: string; reply_to: string; address: string; paused_at: string | null; pause_reason: string | null; inbox: string | null; seen: string | null };

export async function mySender(): Promise<{ loginEmail: string; sender: SenderRow | null }> {
  await io();
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  const { data, error } = await supabase.from("email_accounts").select("from_name, reply_to, address, paused_at, pause_reason").maybeSingle();
  if (error) throw new Error(`sender: ${error.code}`);
  const inbox = data ? await myAddress() : null;
  return { loginEmail: user.email ?? "", sender: data && ({ ...data, reply_to: inbox ?? data.reply_to, inbox, seen: inbox && seenAs(inbox) } as SenderRow) };
}

// Where fans write to this artist, or null when there's no inbox yet.
async function myAddress(): Promise<string | null> {
  const domain = inboxDomain();
  if (!domain) return null;
  const { data } = await (await createClient()).from("inbox_names").select("name").eq("current", true).maybeSingle();
  return data && `${data.name}@${domain}`;
}

export type EmailWords = { subject: string; body: string; button_label: string; button_url: string; city: string; who: Who | null; countries: string[]; fans: string[] };
export type EmailRow = EmailWords & { id: string; status: "draft" | "sending" | "sent" | "stopped"; total: number; sent_at: string | null; updated_at: string };
const EMAIL_COLUMNS = "id, subject, body, button_label, button_url, city, who, countries, fans, status, total, sent_at, updated_at";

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
  return data && ({ ...data, who: cleanWho(data.who) } as EmailRow);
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

export type SequenceStatus = "off" | "on" | "paused";
export type SequenceStats = { part_way: number; finished: number; left: number; steps: Record<string, { sent: number; delivered: number; left: number }> };
export type CanAdd = Record<string, { everyone: number; here: number }>; // by the email they'd start at
export type Sequence = {
  status: SequenceStatus;
  version: number;
  draft: SequenceEmail[]; // what the artist is working on
  live: SequenceEmail[]; // what fans get
  stats: SequenceStats;
  canAdd: CanAdd;
};

// One funnel's email sequence (migration 0015), or null if it has none yet.
export async function mySequence(funnelId: string): Promise<Sequence | null> {
  await io();
  const db = await createClient();
  const [seq, steps, stats, canAdd] = await Promise.all([
    db.from("email_sequences").select("status, draft, version").eq("funnel_id", funnelId).maybeSingle(),
    db.from("email_sequence_steps").select("id, wait:wait_days, subject, body, button_label, button_url, song_title, song_cover, song_url, who").eq("funnel_id", funnelId).is("removed_at", null).order("position"),
    db.rpc("email_sequence_stats", { p_funnel_id: funnelId }),
    db.rpc("email_sequence_can_add", { p_funnel_id: funnelId }),
  ]);
  const error = seq.error ?? steps.error ?? stats.error ?? canAdd.error;
  if (error) throw new Error(`sequence: ${error.code}`);
  if (!seq.data) return null;
  return {
    status: seq.data.status as SequenceStatus,
    version: seq.data.version,
    draft: cleanEmails(seq.data.draft) ?? [],
    live: cleanEmails(steps.data) ?? [],
    stats: stats.data as SequenceStats,
    canAdd: Object.fromEntries((canAdd.data as { step_id: string; everyone: number; here: number }[]).map((r) => [r.step_id, { everyone: r.everyone, here: r.here }])),
  };
}

// Which funnels have a sequence, and whether it's on. Funnel id to status.
export async function mySequences(): Promise<Map<string, SequenceStatus>> {
  await io();
  const { data, error } = await (await createClient()).from("email_sequences").select("funnel_id, status");
  if (error) throw new Error(`sequences: ${error.code}`);
  return new Map(data.map((r) => [r.funnel_id as string, r.status as SequenceStatus]));
}

// Every sequence at a glance, for the Sequences page: what fans get (or, before
// it's on, what's been written so far) and how many have had each one.
export type SequenceGlance = { status: SequenceStatus; emails: SequenceEmail[]; stats: SequenceStats | null };
export async function mySequenceGlances(funnels: string[]): Promise<Map<string, SequenceGlance>> {
  const all = await Promise.all(funnels.map(async (id) => [id, await mySequence(id)] as const));
  return new Map(all.flatMap(([id, s]) => (s ? [[id, { status: s.status, emails: s.status === "off" || !s.live.length ? s.draft : s.live, stats: s.stats }] as const] : [])));
}
