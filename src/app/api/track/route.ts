import { isBot, parseTrackBody } from "@/lib/analytics/stats";
import { cors, fromLivePage, ipHash } from "@/lib/origin";
import { createAdminClient } from "@/lib/supabase/admin";

// Visit analytics from live funnel pages (src/runtime/useTrackView.ts).
//   {t:"view"}  a page was opened: one row in funnel_events.
//   {t:"time"}  how long that page has been on screen so far.
// The page sends plain text (JSON inside), so the browser sends it straight
// away with no CORS check first, and navigator.sendBeacon works as the tab closes.
// The answer is always an empty 204: the page never needs to know.
// Skipped: posts from anywhere but a live page, bots, and floods (track_view
// stops at 300 views an hour from one connection). The IP address is only
// hashed, with a salt that changes every day, so days can't be linked.

export function OPTIONS(request: Request) {
  return new Response(null, {
    status: 204,
    headers: { ...cors(request), "access-control-allow-methods": "POST", "access-control-allow-headers": "content-type", "access-control-max-age": "86400" },
  });
}

export async function POST(request: Request) {
  const done = () => new Response(null, { status: 204, headers: cors(request) });
  if (!fromLivePage(request) || isBot(request.headers.get("user-agent"))) return done();

  const raw = await request.text().catch(() => "");
  if (raw.length > 1000) return done();
  let parsed: unknown = null;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return done();
  }
  const body = parseTrackBody(parsed);
  const admin = createAdminClient();
  if (!body || !admin) return done();

  if (body.t === "view") {
    const day = new Date().toISOString().slice(0, 10);
    await admin.rpc("track_view", {
      p_funnel_id: body.funnelId,
      p_step_id: body.stepId,
      p_visitor_id: body.visitorId,
      p_visit_id: body.visitId,
      p_view_id: body.viewId,
      p_ip_hash: ipHash(request, `track:${day}:`),
    });
  } else {
    await admin.rpc("track_time", { p_view_id: body.viewId, p_seconds: body.seconds });
  }
  return done();
}
