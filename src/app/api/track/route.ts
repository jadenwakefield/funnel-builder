import { isBot, parseTrackBody } from "@/lib/analytics/stats";
import { cors, fromLivePage, ipHash } from "@/lib/origin";
import { createAdminClient } from "@/lib/supabase/admin";

// Visit analytics from live funnel pages (src/runtime/useTrackView.ts).
//   {t:"view"}  a page was opened: one row in funnel_events.
//   {t:"time"}  how long that page has been on screen so far.
//   {t:"do"}    what the fan did there: played, unlocked, opened the form,
//               joined, pressed a button or link. One row in funnel_actions.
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
    const view = {
      p_funnel_id: body.funnelId,
      p_step_id: body.stepId,
      p_visitor_id: body.visitorId,
      p_visit_id: body.visitId,
      p_view_id: body.viewId,
      p_ip_hash: ipHash(request, `track:${day}:`),
    };
    const { error } = await admin.rpc("track_view", { ...view, p_source: body.source || null, p_campaign: body.campaign || null });
    // Before database update 0009 there's nowhere to keep the source: count the visit without it.
    if (error?.code === "PGRST202") await admin.rpc("track_view", view);
  } else if (body.t === "do") {
    await admin.rpc("track_action", { p_view_id: body.viewId, p_type: body.action, p_block_id: body.blockId, p_label: body.label });
  } else {
    await admin.rpc("track_time", { p_view_id: body.viewId, p_seconds: body.seconds });
  }
  return done();
}
