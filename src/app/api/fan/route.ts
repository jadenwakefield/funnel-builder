import { after } from "next/server";
import { saveSpotFor } from "@/lib/events/run";
import { countryFrom } from "@/lib/geo";
import { cors } from "@/lib/origin";
import { mailBase, runQueue } from "@/lib/mail/run";
import { createAdminClient } from "@/lib/supabase/admin";
import { openSurvey, takeAnswers } from "@/lib/surveys/answer";
import { cleanQuestions, isId, ready } from "@/lib/surveys/survey";

// What a live funnel page asks about the fan on it, and the answers they send
// (src/runtime/fanApi.ts). A fan is known only by their key (migration 0018), and
// a survey's questions are public to anyone with its id, as on /s/{id}. Nothing
// here gives away an email address or what anybody answered.

export function OPTIONS(request: Request) {
  const h = cors(request);
  if (!h["access-control-allow-origin"]) return new Response(null, { status: 403 });
  return new Response(null, {
    status: 204,
    headers: { ...h, "access-control-allow-methods": "POST", "access-control-allow-headers": "content-type", "access-control-max-age": "86400" },
  });
}

export async function POST(request: Request) {
  const headers = { ...cors(request), "cache-control": "no-store" };
  const say = (body: unknown, status = 200) => Response.json(body, { status, headers });
  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  if (body?.do === "country") return say(countryFrom(request.headers)); // for the mobile box
  const admin = createAdminClient();
  if (!body || !admin) return say({ error: "Try again soon." }, body ? 503 : 400);
  const key = isId(body.key) ? body.key : null;

  switch (body.do) {
    case "hello": {
      if (!key) return say(null);
      // By its address: a page opened before it knew its id, or a database without update 0020 yet.
      const byId = isId(body.funnel) ? await admin.rpc("fan_hello_on", { p_funnel: body.funnel, p_key: key }) : null;
      const { data, error } = byId && byId.error?.code !== "PGRST202" ? byId : await admin.rpc("fan_hello", { p_slug: String(body.slug ?? "").slice(0, 60), p_key: key });
      return error ? say({ error: "Try again soon." }, 500) : say(data ?? null);
    }
    case "survey": {
      const { survey: s, failed } = await openSurvey(body.id, key);
      if (failed) return say({ error: "Try again soon." }, 500);
      if (!s) return say(null);
      return say({
        title: s.title, intro: s.intro, questions: ready(cleanQuestions(s.questions)), thanks: s.thanks, link_label: s.link_label, link_url: s.link_url,
        purpose: s.purpose, price: s.price, closed: s.closed, decided: s.decided, artist: s.artist ?? "",
      });
    }
    case "answer":
      return say(await takeAnswers(body.id, key, body.given, mailBase(request)));
    case "party": {
      if (!isId(body.id)) return say(null);
      const { data, error } = await admin.rpc("event_open", { p_event: body.id, p_key: key });
      if (error) return say({ error: "Try again soon." }, 500);
      if (!data) return say(null);
      const { title, about, starts_at, minutes, replay, closed, saved, artist } = data;
      return say({ title, about, starts_at, minutes, replay, closed, saved, artist: artist ?? "" });
    }
    case "save": {
      const base = mailBase(request);
      const r = await saveSpotFor(body.id, key, base);
      if (r.mailed) after(() => runQueue(base));
      if (r.saved === "saved" || r.saved === "already") return say({ ok: true });
      return say({ ok: false, error: r.saved === "closed" ? "It's too late to save a spot for this one." : r.saved === "no fan" ? "Join the list first, then save your spot." : "That didn't save. Try again." });
    }
    case "watch": {
      if (!isId(body.id) || !key) return say({ url: null });
      const { data, error } = await admin.rpc("event_watch", { p_event: body.id, p_key: key });
      return error ? say({ error: "Try again soon." }, 500) : say({ url: data ?? null });
    }
  }
  return say({ error: "Nothing here." }, 400);
}
