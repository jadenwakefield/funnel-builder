import { z } from "zod";
import { getConfig } from "@/unlock/config";
import { consentText, EMAIL } from "@/unlock/copy";
import { fail, ok, readBody, tooMany } from "@/unlock/http";
import { kitSubscribe, TAGS } from "@/unlock/kit";
import { errorText, log } from "@/unlock/log";
import { insertLead, setLeadKit } from "@/unlock/store";

// Step 2: email unlock. Saves the lead, subscribes and tags them in Kit, and
// hands back the free gift straight away. A Kit failure is logged and saved
// on the lead (kit_status 'failed') but never stops the gift.

const Body = z.object({
  email: z.string().trim().toLowerCase().max(254).regex(EMAIL),
  segment: z.enum(["listener", "artist"]),
  consent: z.literal(true),
  company: z.string().max(200).optional(), // honeypot: people never see it
});

export async function POST(request: Request) {
  const cfg = getConfig();
  if (!cfg) return fail("not_ready", "This page isn't ready yet. Try again soon.", 503);
  if (tooMany(request, "optin", 10)) return fail("slow_down", "Too many tries. Wait a few minutes and try again.", 429);
  const body = await readBody(request, Body);
  if (!body) return fail("bad_input", "Enter a real email address and pick listener or artist.");
  if (body.company) return ok({ leadToken: null }); // a bot filled the hidden box

  let lead;
  try {
    lead = await insertLead({ email: body.email, segment: body.segment, consent_text: consentText(cfg.artist) });
  } catch (e) {
    log("lead_save_failed", { error: errorText(e) }, "error");
    return fail("server", "That didn't save. Try again in a moment.", 500);
  }

  try {
    const status = await kitSubscribe(cfg.kitApiKey, body.email, [TAGS.optin, TAGS[body.segment]]);
    await setLeadKit(lead.id, status, null);
  } catch (e) {
    log("kit_failed", { lead: lead.id, step: "optin", error: errorText(e) }, "error");
    await setLeadKit(lead.id, "failed", errorText(e)).catch(() => {});
  }

  log("lead", { lead: lead.id, segment: body.segment });
  return ok({ leadToken: lead.token, giftName: cfg.gift.name, giftUrl: cfg.gift.url });
}
