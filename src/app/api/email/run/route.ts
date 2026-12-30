import { createHash, timingSafeEqual } from "node:crypto";
import { runAlerts } from "@/lib/alerts/run";
import { telegramConfig } from "@/lib/alerts/telegram";
import { recheckDomains } from "@/lib/domains/run";
import { queueReminders } from "@/lib/events/run";
import { runKit } from "@/lib/kit/run";
import { mailBase, runQueue } from "@/lib/mail/run";
import { runProspects } from "@/lib/notion/run";
import { mailConfig } from "@/lib/mail/transport";

// Netlify's timer (netlify/functions/email-queue.mjs) calls this every 5 minutes
// to send whatever is still waiting: fan emails, and new-fan alerts to artists'
// phones that didn't go the first time (docs/ALERTS.md). It keeps Kit and Notion in step too. EMAIL_RUN_SECRET keeps everyone else out.
// On this computer, where email only goes to the test inbox, no secret is needed.

const hash = (s: string) => createHash("sha256").update(s).digest();

export async function POST(request: Request) {
  const config = mailConfig(process.env);
  if (!config && !telegramConfig(process.env)) return new Response("Not set up", { status: 503 });
  const secret = (process.env.EMAIL_RUN_SECRET ?? "").trim();
  const given = (request.headers.get("authorization") ?? "").replace(/^Bearer /, "");
  const open = config?.kind === "mailpit" && !secret;
  if (!open && (secret.length < 32 || !timingSafeEqual(hash(given), hash(secret)))) return new Response("No", { status: 401 });
  const base = mailBase(request);
  await queueReminders(base); // listening parties: the day before, and an hour before
  // Are artists' own web addresses still pointing here (docs/ADDRESSES.md)?
  // And their Kit and Fans lists the same (docs/KIT.md)?
  const [mail, alerts] = await Promise.all([runQueue(base), runAlerts(base), recheckDomains(), runKit(), runProspects()]);
  return Response.json({ ...mail, alerts });
}
