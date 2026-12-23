import { z } from "zod";
import { AddressSchema, TokenSchema, toRecipient } from "@/unlock/address";
import { pageById } from "@/unlock/config";
import { buildCart } from "@/unlock/flow";
import { getFulfilment } from "@/unlock/fulfilment";
import { fail, ok, readBody, tooMany } from "@/unlock/http";
import { errorText, log } from "@/unlock/log";
import { leadByToken } from "@/unlock/store";

// While the buyer types their address: the printer's real shipping cost to it.
// Shown on the page; the checkout route works it out again itself before
// charging, so this number is never trusted on its own.

const Body = z.object({ leadToken: TokenSchema, address: AddressSchema, bumpIds: z.array(z.uuid()).max(3) });

export async function POST(request: Request) {
  if (tooMany(request, "quote", 40)) return fail("slow_down", "Too many tries. Wait a few minutes and try again.", 429);
  const body = await readBody(request, Body);
  if (!body) return fail("bad_input", "Check your address.");
  const lead = await leadByToken(body.leadToken);
  const page = lead && (await pageById(lead.funnel_id));
  if (!lead || !page) return fail("no_lead", "Start again from the beginning.", 404);
  const cart = buildCart(page.plan, body.bumpIds);
  if (!cart?.needsShipping) return fail("changed", "This offer just changed. Reload the page.", 409);

  try {
    const items = cart.items.filter((i) => i.kind === "physical").map((i) => ({ ref: i.printful_variant_id ?? i.id, quantity: 1 }));
    const q = await getFulfilment().quoteShipping(toRecipient(body.address, lead.email), items);
    return ok({ shippingCents: q.cents, shippingName: q.name });
  } catch (e) {
    log("quote_failed", { lead: lead.id, country: body.address.country, error: errorText(e) }, "error");
    return fail("no_shipping", "We couldn't work out shipping to that address. Check it and try again.", 422);
  }
}
