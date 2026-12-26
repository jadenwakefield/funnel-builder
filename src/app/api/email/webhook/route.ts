import { after } from "next/server";
import { tellAdmins } from "@/lib/mail/admin";
import { inboxConfig } from "@/lib/mail/inbox";
import { takeEmail } from "@/lib/mail/inboxStore";
import { mailBase, mailLog } from "@/lib/mail/run";
import { readReport, verifySignature } from "@/lib/mail/signature";
import { createAdminClient } from "@/lib/supabase/admin";

// Resend's delivery reports (Resend > Webhooks: email.delivered, email.bounced,
// email.complained, email.failed, email.suppressed). The signing secret goes in
// RESEND_WEBHOOK_SECRET. A dead address or a spam report stops emails to that
// fan, and email_event() pauses an artist whose results go bad.
// email.received is somebody writing to an artist (docs/INBOX.md).
// A 500 makes Resend try again; the same report twice changes nothing.

export async function POST(request: Request) {
  const secret = inboxConfig(process.env)?.secret ?? process.env.RESEND_WEBHOOK_SECRET ?? "";
  const db = createAdminClient();
  if (!secret || !db) return new Response("Not set up", { status: 503 });
  const raw = await request.text();
  if (!verifySignature(secret, request.headers, raw)) return new Response("Bad signature", { status: 400 });

  let event: { type?: string } | null;
  try {
    event = JSON.parse(raw);
  } catch {
    return new Response("Bad report", { status: 400 });
  }
  if (event?.type === "email.received") return (await takeEmail(event, mailBase(request))) ? new Response(null, { status: 200 }) : new Response("Failed: retry", { status: 500 });
  const report = readReport(event);
  if (!report) return new Response(null, { status: 200 }); // somebody else's email, or an event we don't use

  const { data: paused, error } = await db.rpc("email_event", { p_message: report.message, p_type: report.type, p_provider: report.provider, p_detail: report.detail });
  if (error) {
    mailLog("report_failed", { code: error.code, type: report.type });
    return new Response("Failed: retry", { status: 500 });
  }
  if (paused) {
    mailLog("artist_paused", { artist: paused });
    after(() => tellAdmins(paused, mailBase(request)));
  }
  return new Response(null, { status: 200 });
}
