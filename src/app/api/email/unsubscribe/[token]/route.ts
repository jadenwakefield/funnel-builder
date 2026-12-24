import { createAdminClient } from "@/lib/supabase/admin";

// The unsubscribe button Gmail and Apple Mail draw next to the sender's name
// (RFC 8058): the mail app POSTs here and the fan never leaves their inbox.
// Opening the address does nothing but show the unsubscribe page, so link
// checkers can't unsubscribe anyone.

const TOKEN = /^[0-9a-f-]{36}$/i;
type Context = { params: Promise<{ token: string }> };

export async function POST(_request: Request, { params }: Context) {
  const { token } = await params;
  const db = createAdminClient();
  if (!db) return new Response("Try again soon", { status: 503 });
  if (!TOKEN.test(token)) return new Response("Not found", { status: 404 });
  const { data, error } = await db.rpc("fan_unsubscribe", { p_token: token, p_confirm: true });
  if (error) return new Response("Try again soon", { status: 500 });
  return data ? new Response("You're unsubscribed.") : new Response("Not found", { status: 404 });
}

export async function GET(request: Request, { params }: Context) {
  const { token } = await params;
  return Response.redirect(new URL(`/u/${TOKEN.test(token) ? token : "x"}`, process.env.NEXT_PUBLIC_APP_URL || request.url), 303);
}
