import { createHash, timingSafeEqual } from "node:crypto";
import { mailBase, runQueue } from "@/lib/mail/run";
import { mailConfig } from "@/lib/mail/transport";

// Netlify's timer (netlify/functions/email-queue.mjs) calls this every 5 minutes
// to send whatever is still waiting. EMAIL_RUN_SECRET keeps everyone else out.
// On this computer, where email only goes to the test inbox, no secret is needed.

const hash = (s: string) => createHash("sha256").update(s).digest();

export async function POST(request: Request) {
  const config = mailConfig(process.env);
  if (!config) return new Response("Not set up", { status: 503 });
  const secret = (process.env.EMAIL_RUN_SECRET ?? "").trim();
  const given = (request.headers.get("authorization") ?? "").replace(/^Bearer /, "");
  const open = config.kind === "mailpit" && !secret;
  if (!open && (secret.length < 32 || !timingSafeEqual(hash(given), hash(secret)))) return new Response("No", { status: 401 });
  return Response.json(await runQueue(mailBase(request)));
}
