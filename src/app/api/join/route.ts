import { after } from "next/server";
import { withVersion } from "@/lib/abtest";
import { sourceName, tidy } from "@/lib/analytics/source";
import { runAlerts } from "@/lib/alerts/run";
import { saveSpotFor } from "@/lib/events/run";
import { runProspects } from "@/lib/notion/run";
import { cors, ipHash } from "@/lib/origin";
import { isCountry, readMobile } from "@/lib/phone";
import { consentLine, cleanPhone, EMAIL } from "@/lib/consent";
import { canSend, mailBase, mailLog, runQueue } from "@/lib/mail/run";
import { welcomeFor } from "@/lib/mail/welcome";
import { createAdminClient } from "@/lib/supabase/admin";
import { isId } from "@/lib/surveys/survey";
import { allBlocks } from "@/lib/tree";
import type { Block, Funnel } from "@/lib/types";

// A fan presses the button on a live funnel's email form. Single opt-in
// (Jaden, 12 Dec): pressing the button under the consent line is the yes,
// so the fan is saved straight away and no "confirm" email is sent. They get a
// welcome email with their download instead (docs/EMAIL.md).
// The artist comes from the published funnel inside fan_join(), never from
// the browser, and the consent saved is the line this server works out from
// the published form, not anything the browser sends.

// The page is shown through the artist's own site, so the sign-up comes
// from there: cors() allows that one site to post here, nothing else.
export function OPTIONS(request: Request) {
  const h = cors(request);
  if (!h["access-control-allow-origin"]) return new Response(null, { status: 403 });
  return new Response(null, {
    status: 204,
    headers: { ...h, "access-control-allow-methods": "POST", "access-control-allow-headers": "content-type", "access-control-max-age": "86400" },
  });
}

function findForm(blocks: Block[], id: string): Block | null {
  for (const b of blocks) {
    if (b.id === id && b.type === "form") return b;
    for (const col of b.children ?? []) {
      const hit = findForm(col, id);
      if (hit) return hit;
    }
  }
  return null;
}

const text = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "");

export async function POST(request: Request) {
  const headers = cors(request);
  const fail = (error: string, status = 400) => Response.json({ error }, { status, headers });
  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  if (!body) return fail("That didn't come through. Try again.");
  if (text(body.company, 200)) return Response.json({ ok: true }, { headers }); // honeypot: pretend it worked

  const stepId = text(body.stepId, 36);
  const formId = text(body.formId, 40);
  const email = text(body.email, 254).toLowerCase();
  if (!EMAIL.test(email)) return fail("Enter a real email address.");
  const admin = createAdminClient();
  if (!admin) return fail("Sign-up isn't working right now. Try again soon.", 503);

  // The live copy of the funnel, to find the form and the consent line it shows.
  // By its address: a page opened before it knew its id, or a database without update 0020 yet.
  const byId = isId(body.funnel) ? await admin.rpc("published_by_id", { p_funnel: body.funnel }) : null;
  const { data: funnel } = byId && byId.error?.code !== "PGRST202" ? byId : await admin.rpc("get_published_funnel", { p_slug: text(body.slug, 60) });
  // In an A/B test, the version this fan saw: the consent saved must be the line they read.
  const f = funnel ? withVersion(funnel as Funnel, body.version === "b" ? "b" : "a") : null;
  const step = f?.steps.find((s) => s.id === stepId);
  const form = step ? findForm(step.blocks, formId) : null;
  if (!f || !step || !form) return fail("This page has changed. Refresh and try again.", 404);

  // With the country line, a mobile is checked against that country's own rules, as the page did.
  const rang = form.props.askPhone ? text(body.phone, 30) : "";
  const picked = form.props.askPhone && form.props.phoneCountry ? text(body.country, 2).toUpperCase() : "";
  const mobile = form.props.phoneCountry ? readMobile(rang, picked) : null;
  const phone = form.props.phoneCountry ? (mobile === "" ? "" : (mobile?.phone ?? null)) : cleanPhone(rang);
  if (phone === null) return fail("Check your mobile number and its country, or leave it empty.");

  const replaces = text(body.replaces, 36);

  const { data, error } = await admin.rpc("fan_join", {
    p_funnel_id: f.id,
    p_step_id: step.id,
    p_form_id: form.id,
    p_email: email,
    p_name: form.props.askName ? text(body.name, 80) : "",
    p_phone: phone,
    p_city: form.props.askCity ? text(body.city, 80) : "",
    p_consent: consentLine(form.props),
    p_ip_hash: ipHash(request),
    p_replaces: /^[0-9a-f-]{36}$/i.test(replaces) ? replaces : null,
  });
  if (error) {
    if (error.message.includes("too many")) return fail("Too many sign-ups from this connection. Try again later.", 429);
    if (error.message.includes("form not found")) return fail("This page has changed. Refresh and try again.", 404);
    return fail("Couldn't save that. Try again.", 500);
  }
  const out = data as { token: string; gift: string | null };
  // What they picked, with or without a mobile. If they picked nothing, their number's own country.
  const country = isCountry(picked) ? picked : mobile ? mobile.country : "";
  if (country) {
    const set = await admin.from("fan_contacts").update({ country }).eq("unsubscribe_token", out.token);
    if (set.error) console.log(JSON.stringify({ scope: "join", event: "country_not_saved", code: set.error.code }));
  }
  // "I make music too" (docs/MAKES-MUSIC.md). Before the alert, so it can say so.
  if (form.props.askMusic && body.music === true) {
    const [source, campaign] = text(body.from, 120).split(" / ");
    const from = [tidy(source, 40), tidy(campaign, 60)].filter(Boolean);
    const marked = await admin.rpc("fan_makes_music", { p_token: out.token, p_funnel_id: f.id, p_from: from.map((s, i) => (i ? s : sourceName(s))).join(" / ") });
    if (marked.error) console.log(JSON.stringify({ scope: "join", event: "music_not_saved", code: marked.error.code }));
    else after(() => runProspects());
  }
  after(() => runAlerts(mailBase(request))); // tells the artist's phone (docs/ALERTS.md)
  const gift = out.gift && /^https?:\/\//.test(out.gift) ? out.gift : null;

  // Whether an email is on its way to them, so the page can say where to look.
  let mailed = false;

  // Joining on a page with a listening party saves their spot too.
  for (const b of allBlocks(step.blocks)) {
    if (b.type === "party" && (await saveSpotFor(b.props.party, out.token, mailBase(request))).mailed) {
      mailed = true;
      after(() => runQueue(mailBase(request)));
    }
  }

  // The fan is saved and has their gift on the page, whatever happens here.
  // With an email sequence on for this funnel, its first email is the welcome
  // (migration 0015). Without one, or if that fails, they get the usual one.
  if (canSend()) {
    const joined = await admin.rpc("email_sequence_join", { p_funnel_id: f.id, p_token: out.token, p_gift: gift ?? "" });
    if (joined.error) mailLog("sequence_join_failed", { code: joined.error.code });
    else if (joined.data !== "off") {
      if (joined.data !== "limit") after(() => runQueue(mailBase(request)));
      return Response.json({ ok: true, token: out.token, gift, mailed: mailed || joined.data === "started" }, { headers });
    }
  }
  const mail = canSend() ? welcomeFor(form.props, gift) : null;
  if (mail) {
    const queued = await admin.rpc("email_welcome", { p_token: out.token, p_subject: mail.subject, p_body: mail.body, p_button_label: mail.buttonLabel, p_button_url: mail.buttonUrl });
    if (queued.error) mailLog("welcome_failed", { code: queued.error.code });
    else if (queued.data) {
      mailed = true;
      after(() => runQueue(mailBase(request)));
    }
  }
  return Response.json({ ok: true, token: out.token, gift, mailed }, { headers });
}
