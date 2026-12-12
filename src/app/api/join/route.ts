import { createHash } from "node:crypto";
import { consentLine, cleanPhone, EMAIL } from "@/lib/consent";
import { createAdminClient } from "@/lib/supabase/admin";
import type { Block, Funnel } from "@/lib/types";

// A fan presses the button on a live funnel's email form. Single opt-in
// (Jaden, 12 Dec): pressing the button under the consent line is the yes,
// so the fan is saved straight away and no "confirm" email is sent.
// The artist comes from the published funnel inside fan_join(), never from
// the browser, and the consent saved is the line this server works out from
// the published form, not anything the browser sends.

const fail = (error: string, status = 400) => Response.json({ error }, { status });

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
  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  if (!body) return fail("That didn't come through. Try again.");
  if (text(body.company, 200)) return Response.json({ ok: true }); // honeypot: pretend it worked

  const slug = text(body.slug, 60);
  const stepId = text(body.stepId, 36);
  const formId = text(body.formId, 40);
  const email = text(body.email, 254).toLowerCase();
  if (!EMAIL.test(email)) return fail("Enter a real email address.");
  const phone = cleanPhone(text(body.phone, 30));
  if (phone === null) return fail("Check your mobile number, or leave it empty.");

  const admin = createAdminClient();
  if (!admin) return fail("Sign-up isn't working right now. Try again soon.", 503);

  // The live copy of the funnel, to find the form and the consent line it shows.
  const { data: funnel } = await admin.rpc("get_published_funnel", { p_slug: slug });
  const f = funnel as Funnel | null;
  const step = f?.steps.find((s) => s.id === stepId);
  const form = step ? findForm(step.blocks, formId) : null;
  if (!f || !step || !form) return fail("This page has changed. Refresh and try again.", 404);

  const ip = (request.headers.get("x-forwarded-for") ?? "").split(",")[0].trim() || request.headers.get("x-real-ip") || "";
  const ipHash = ip ? createHash("sha256").update(`${ip}:${process.env.SUPABASE_SERVICE_ROLE_KEY}`).digest("hex").slice(0, 32) : null;
  const replaces = text(body.replaces, 36);

  const { data, error } = await admin.rpc("fan_join", {
    p_funnel_id: f.id,
    p_step_id: step.id,
    p_form_id: form.id,
    p_email: email,
    p_name: form.props.askName ? text(body.name, 80) : "",
    p_phone: form.props.askPhone ? phone : "",
    p_city: form.props.askCity ? text(body.city, 80) : "",
    p_consent: consentLine(form.props),
    p_ip_hash: ipHash,
    p_replaces: /^[0-9a-f-]{36}$/i.test(replaces) ? replaces : null,
  });
  if (error) {
    if (error.message.includes("too many")) return fail("Too many sign-ups from this connection. Try again later.", 429);
    if (error.message.includes("form not found")) return fail("This page has changed. Refresh and try again.", 404);
    return fail("Couldn't save that. Try again.", 500);
  }
  const out = data as { token: string; gift: string | null };
  return Response.json({ ok: true, token: out.token, gift: out.gift && /^https?:\/\//.test(out.gift) ? out.gift : null });
}
