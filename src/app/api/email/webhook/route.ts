import { after } from "next/server";
import { tellAdmins } from "@/lib/mail/admin";
import { mailBase, mailLog } from "@/lib/mail/run";
import { readReport, verifySignature } from "@/lib/mail/signature";
import { createAdminClient } from "@/lib/supabase/admin";

// Resend's delivery reports (Resend > Webhooks: email.delivered, email.bounced,
// email.complained, email.failed, email.suppressed). The signing secret goes in
// RESEND_WEBHOOK_SECRET. A dead address or a spam report stops emails to that
// fan, and email_event() pauses an artist whose results go bad.
// A 500 makes Resend try again; the same report twice changes nothing.

export async function POST(request: Request) {
  const secret = process.env.RESEND_WEBHOOK_SECRET ?? "";
  const db = createAdminClient();
  if (!secret || !db) return new Response("Not set up", { status: 503 });
  const raw = await request.text();
  if (!verifySignature(secret, request.headers, raw)) return new Response("Bad signature", { status: 400 });

  let report: ReturnType<typeof readReport> = null;
  try {
    report = readReport(JSON.parse(raw));
  } catch {
    return new Response("Bad report", { status: 400 });
  }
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
