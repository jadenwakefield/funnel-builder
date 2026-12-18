import { z } from "zod";
import { AddressSchema, TokenSchema, toRecipient } from "@/unlock/address";
import { getConfig } from "@/unlock/config";
import { getFulfilment } from "@/unlock/fulfilment";
import { fail, ok, readBody, tooMany } from "@/unlock/http";
import { errorText, log } from "@/unlock/log";
import { leadByToken } from "@/unlock/store";

// Step 3, while the buyer types their address: the printer's real shipping
// cost to it. Shown on the page; the checkout route works it out again
// itself before charging, so this number is never trusted on its own.

const Body = z.object({ leadToken: TokenSchema, address: AddressSchema });

export async function POST(request: Request) {
  const cfg = getConfig();
  if (!cfg) return fail("not_ready", "This page isn't ready yet. Try again soon.", 503);
  if (tooMany(request, "quote", 40)) return fail("slow_down", "Too many tries. Wait a few minutes and try again.", 429);
  const body = await readBody(request, Body);
  if (!body) return fail("bad_input", "Check your address.");
  const lead = await leadByToken(body.leadToken);
  if (!lead) return fail("no_lead", "Start again from the beginning.", 404);

  try {
    const q = await getFulfilment(cfg).quoteShipping(toRecipient(body.address, lead.email), [{ ref: cfg.tripwire.syncVariantId, quantity: 1 }]);
    return ok({ shippingCents: q.cents, shippingName: q.name, handlingCents: cfg.tripwire.handlingCents, bumpCents: cfg.bump.priceCents });
  } catch (e) {
    log("quote_failed", { lead: lead.id, country: body.address.country, error: errorText(e) }, "error");
    return fail("no_shipping", "We couldn't work out shipping to that address. Check it and try again.", 422);
  }
}
