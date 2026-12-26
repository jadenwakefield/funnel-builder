import { askResend, inboxConfig, type InboxFile } from "@/lib/mail/inbox";
import { createClient } from "@/lib/supabase/server";

// A file a fan sent. It stays with Resend, on its own web address, and never
// passes through the builder. Resend keeps it for 30 days.

const say = (text: string, status: number) => new Response(text, { status, headers: { "content-type": "text/plain; charset=utf-8" } });

export async function GET(_request: Request, { params }: RouteContext<"/inbox/file/[message]/[file]">) {
  const { message, file } = await params;
  const config = inboxConfig(process.env);
  if (!config || !/^[0-9a-f-]{36}$/i.test(message)) return say("That file isn't here.", 404);
  // RLS: only a message in this artist's own inbox.
  const { data } = await (await createClient()).from("inbox_messages").select("provider_id, files").eq("id", message).maybeSingle();
  if (!data?.provider_id || !(data.files as InboxFile[]).some((f) => f.id === file)) return say("That file isn't here.", 404);
  const got = await askResend(config, `${data.provider_id}/attachments/${file}`);
  if (!got.ok) return got.gone ? say("This file has gone. Files can be opened for 30 days after they arrive. Ask them to send it again.", 410) : say("That file didn't open. Try again in a minute.", 502);
  const url = (got.body as { download_url?: string } | null)?.download_url ?? "";
  return /^https:\/\//.test(url) || config.api.startsWith("http://127.0.0.1") ? new Response(null, { status: 307, headers: { location: url, "referrer-policy": "no-referrer", "cache-control": "no-store" } }) : say("That file didn't open.", 502);
}
