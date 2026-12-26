import { after } from "next/server";
import { z } from "zod";
import { runAlerts } from "@/lib/alerts/run";
import { mailBase } from "@/lib/mail/run";
import { welcomeSongFan } from "@/lib/mail/song";
import { ipHash } from "@/lib/origin";
import { pageBySlug } from "@/unlock/config";
import { consentText, EMAIL } from "@/unlock/copy";
import { fail, ok, readBody, tooMany } from "@/unlock/http";
import { errorText, log } from "@/unlock/log";
import { joinPage } from "@/unlock/store";

// Step 2: the email. Saves the fan and gives back the token for the next page.
// Works on every page, with or without an offer.

const Body = z.object({
  slug: z.string().max(60),
  email: z.string().trim().toLowerCase().max(254).regex(EMAIL),
  segment: z.enum(["listener", "artist"]),
  consent: z.literal(true),
  company: z.string().max(200).optional(), // honeypot: people never see it
});

export async function POST(request: Request) {
  if (tooMany(request, "optin", 10)) return fail("slow_down", "Too many tries. Wait a few minutes and try again.", 429);
  const body = await readBody(request, Body);
  if (!body) return fail("bad_input", "Enter a real email address and pick listener or artist.");
  if (body.company) return ok({ leadToken: null }); // a bot filled the hidden box
  const page = await pageBySlug(body.slug);
  if (!page) return fail("not_ready", "This page isn't live any more.", 404);

  try {
    const lead = await joinPage({
      funnelId: page.id,
      email: body.email,
      segment: body.segment,
      consent: consentText(page.artist, !!page.plan.gift || !!page.plan.item),
      ipHash: ipHash(request, "unlock:"),
    });
    if (lead === "too_many") return fail("slow_down", "Too many sign-ups from this connection. Try again later.", 429);
    log("lead", { lead: lead.id, page: page.id, segment: body.segment, live: page.live });
    if (page.live) after(() => welcomeSongFan({ artistId: page.artistId, email: body.email, song: page.songTitle, gift: page.plan.gift }, request));
    if (page.live) after(() => runAlerts(mailBase(request))); // tells the artist's phone (docs/ALERTS.md)
    return ok({ leadToken: lead.token });
  } catch (e) {
    log("lead_save_failed", { page: page.id, error: errorText(e) }, "error");
    return fail("server", "That didn't save. Try again in a moment.", 500);
  }
}
