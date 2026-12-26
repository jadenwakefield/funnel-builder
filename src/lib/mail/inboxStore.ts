import "server-only";
import { io } from "next/cache";
import { redirect } from "next/navigation";
import { after } from "next/server";
import { tellReply } from "@/lib/alerts/run";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { askResend, inboxConfig, readEmail, readReceived, splitQuote, type InboxFile } from "./inbox";
import { mailLog } from "./run";

// The Inbox (migration 0019). Everything the artist reads goes through RLS:
// their own conversations only.

// Resend says somebody wrote. False = try again later.
export async function takeEmail(event: unknown, base: string): Promise<boolean> {
  const config = inboxConfig(process.env);
  const db = createAdminClient();
  if (!config || !db) return false; // not switched on yet: Resend holds on to it and tries again
  const got = readReceived(event, config.domain);
  if (!got?.names.length) return true; // not for an artist
  const asked = await askResend(config, got.id);
  if (!asked.ok) {
    mailLog("inbox_fetch_failed", { problem: asked.problem });
    return asked.gone;
  }
  const mail = readEmail(asked.body, config.domain);
  if (!mail || mail === "auto") {
    mailLog("inbox_left_out", { why: mail ?? "unreadable" });
    return true;
  }
  let ok = true;
  for (const name of got.names) {
    const { data, error } = await db.rpc("inbox_receive", {
      p_name: name, p_provider: got.id, p_message_id: mail.messageId, p_from: mail.from, p_from_name: mail.name,
      p_subject: mail.subject, p_body: mail.body, p_snippet: Array.from(splitQuote(mail.body).said).slice(0, 400).join(""), p_files: mail.files, p_verified: mail.verified,
    });
    if (error) {
      mailLog("inbox_save_failed", { code: error.code });
      ok = false;
      continue;
    }
    const added = data as { artist: string; thread: string; tell: boolean } | null;
    if (added?.tell) after(() => tellReply(added.artist, added.thread, mail.name, mail.from, base));
  }
  return ok;
}

export type ThreadRow = { id: string; email: string; name: string | null; subject: string; snippet: string; unread: boolean; last_at: string };
const COLUMNS = "id, email, name, subject, snippet, unread, last_at";
const PAGE = 50;
const UUID = /^[0-9a-f-]{36}$/i;

async function signedIn() {
  await io();
  const db = await createClient();
  const { data } = await db.auth.getUser();
  if (!data.user) redirect("/login");
  return db;
}

// Newest first. `before` is the last one on the page before.
export async function myThreads(before?: string): Promise<{ threads: ThreadRow[]; older: string | null }> {
  const db = await signedIn();
  let q = db.from("inbox_threads").select(COLUMNS).order("last_at", { ascending: false }).limit(PAGE + 1);
  if (before && !Number.isNaN(Date.parse(before))) q = q.lt("last_at", before);
  const { data, error } = await q;
  if (error) throw new Error(`inbox: ${error.code}`);
  const threads = (data as ThreadRow[]).slice(0, PAGE);
  return { threads, older: data.length > PAGE ? threads[PAGE - 1].last_at : null };
}

export async function myUnread(): Promise<number> {
  await io();
  const { count } = await (await createClient()).from("inbox_threads").select("id", { count: "exact", head: true }).eq("unread", true);
  return count ?? 0;
}

export type MessageRow = { id: string; direction: "in" | "out"; status: "received" | "sending" | "sent"; subject: string; body: string; files: InboxFile[]; verified: boolean; created_at: string };
export type FanFacts = { city: string | null; created_at: string; unsubscribed_at: string | null };

export async function myThread(id: string): Promise<{ thread: ThreadRow; messages: MessageRow[]; fan: FanFacts | null } | null> {
  if (!UUID.test(id)) return null;
  const db = await signedIn();
  const { data: thread, error } = await db.from("inbox_threads").select(COLUMNS).eq("id", id).maybeSingle();
  if (error) throw new Error(`conversation: ${error.code}`);
  if (!thread) return null;
  const [messages, fan] = await Promise.all([
    db.from("inbox_messages").select("id, direction, status, subject, body, files, verified, created_at").eq("thread_id", id).order("created_at", { ascending: false }).limit(200),
    db.from("fan_contacts").select("city, created_at, unsubscribed_at").eq("email", thread.email).maybeSingle(),
  ]);
  if (messages.error) throw new Error(`messages: ${messages.error.code}`);
  return { thread: thread as ThreadRow, messages: (messages.data as MessageRow[]).reverse(), fan: fan.data };
}
