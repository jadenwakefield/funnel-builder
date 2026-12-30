"use server";

import { refresh } from "next/cache";
import { redirect } from "next/navigation";
import { answerSubject } from "@/lib/mail/inbox";
import { renderAnswer } from "@/lib/mail/render";
import { inboxDomain, mailLog, sendDirect } from "@/lib/mail/run";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

// The Inbox's buttons. The database checks every conversation is this artist's.

export type Sent = { ok: true } | { ok: false; error: string };

const UUID = /^[0-9a-f-]{36}$/i;
const FAILED = "That didn't send. Your words are still here, so try again.";

// `id` is made on the page and stays the same until it has gone, so pressing
// Send twice can't send two.
export async function answer(id: string, thread: string, words: string): Promise<Sent> {
  const domain = inboxDomain();
  const admin = createAdminClient();
  if (!domain || !admin) return { ok: false, error: "The Inbox isn't switched on for this builder yet." };
  if (!UUID.test(id) || !UUID.test(thread) || typeof words !== "string") return { ok: false, error: FAILED };
  const body = words.trim();
  if (!body) return { ok: false, error: "Write something first." };
  if (body.length > 20_000) return { ok: false, error: "That's too long for one email. Keep it under 20,000 characters." };

  const { data, error } = await (await createClient()).rpc("inbox_answer", { p_id: id, p_thread: thread, p_body: body });
  if (error) {
    return { ok: false, error: error.message === "sending paused" ? "Your emails are paused, so this wasn't sent." : error.code === "P0002" ? "This conversation isn't here any more. Refresh the page." : FAILED };
  }
  const to = data as { done?: true; to: string; subject: string; from_name: string; name: string; message_id: string | null };
  if (!to.done) {
    const address = `${to.name}@${domain}`;
    const problem = await sendDirect({ ...renderAnswer(body), id, to: to.to, subject: answerSubject(to.subject), fromName: to.from_name, fromEmail: address, replyTo: address, inReplyTo: to.message_id, unsubscribeUrl: null });
    const saved = await admin.rpc("inbox_answered", { p_id: id, p_ok: !problem });
    if (saved.error) mailLog("inbox_answer_save_failed", { code: saved.error.code });
    if (problem) return { ok: false, error: FAILED };
  }
  refresh();
  return { ok: true };
}

export async function markRead(thread: string): Promise<void> {
  if (!UUID.test(thread)) return;
  await (await createClient()).from("inbox_threads").update({ unread: false }).eq("id", thread);
  refresh();
}

export async function markUnread(thread: string): Promise<void> {
  if (UUID.test(thread)) await (await createClient()).from("inbox_threads").update({ unread: true }).eq("id", thread);
  redirect("/inbox");
}

export async function deleteThread(thread: string): Promise<void> {
  if (UUID.test(thread)) await (await createClient()).from("inbox_threads").delete().eq("id", thread);
  redirect("/inbox");
}
