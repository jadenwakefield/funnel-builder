import { z } from "zod";
import { AddressSchema, TokenSchema, toRecipient } from "@/unlock/address";
import { getConfig } from "@/unlock/config";
import { getFulfilment } from "@/unlock/fulfilment";
import { fail, ok, readBody, tooMany } from "@/unlock/http";
import { errorText, log } from "@/unlock/log";
import { CURRENCY, formatMoney, orderTotal } from "@/unlock/money";
import { insertOrder, lastCustomerId, leadByToken, recentOrders, updateOrder } from "@/unlock/store";
import { stripeFor } from "@/unlock/stripe";

// Step 3, the buyer presses Pay: work out the price here (live shipping +
// handling + bump), write the order BEFORE any money moves, then make the
// Stripe payment for the page to confirm. The card is saved for later
// (setup_future_usage off_session) so the upsell is one click.
// Stripe docs: payments/advanced/save-during-payment, payments/accept-a-payment-deferred.

const Body = z.object({
  leadToken: TokenSchema,
  address: AddressSchema,
  bump: z.boolean(),
  expectedTotal: z.number().int().positive(), // what the buyer was shown
});

export async function POST(request: Request) {
  const cfg = getConfig();
  if (!cfg) return fail("not_ready", "Checkout isn't ready yet. Try again soon.", 503);
  if (tooMany(request, "checkout", 10)) return fail("slow_down", "Too many tries. Wait a few minutes and try again.", 429);
  const body = await readBody(request, Body);
  if (!body) return fail("bad_input", "Check your address and try again.");
  const lead = await leadByToken(body.leadToken);
  if (!lead) return fail("no_lead", "Start again from the beginning.", 404);

  // Card-testing guard: a handful of tries an hour per person is plenty.
  const recent = await recentOrders(lead.id, 60 * 60_000);
  if (recent.length >= 8) {
    log("checkout_limited", { lead: lead.id, tries: recent.length }, "error");
    return fail("slow_down", "Too many tries. Wait an hour and try again, or use a different card.", 429);
  }

  const printer = getFulfilment(cfg);
  const recipient = toRecipient(body.address, lead.email);
  let quote;
  try {
    quote = await printer.quoteShipping(recipient, [{ ref: cfg.tripwire.syncVariantId, quantity: 1 }]);
  } catch (e) {
    log("quote_failed", { lead: lead.id, country: body.address.country, error: errorText(e) }, "error");
    return fail("no_shipping", "We couldn't work out shipping to that address. Check it and try again.", 422);
  }
  const parts = { shippingCents: quote.cents, handlingCents: cfg.tripwire.handlingCents, bump: body.bump, bumpCents: cfg.bump.priceCents };
  const total = orderTotal(parts);
  if (total !== body.expectedTotal) {
    // Never charge an amount the buyer wasn't shown.
    return Response.json(
      { error: { code: "price_changed", message: `Shipping just changed. Your total is now ${formatMoney(total)}. Press Pay again to accept it.` }, shippingCents: quote.cents, shippingName: quote.name },
      { status: 409, headers: { "cache-control": "no-store" } },
    );
  }

  const stripe = stripeFor(cfg);
  try {
    const customer =
      recent[0]?.stripe_customer_id ??
      (await lastCustomerId(lead.id)) ??
      (await stripe.customers.create({ email: lead.email, metadata: { unlock_lead_id: lead.id } }, { idempotencyKey: `unlock-customer-${lead.id}` })).id;

    // The fulfilment record, before the charge.
    const order = await insertOrder({
      lead_id: lead.id,
      email: lead.email,
      currency: CURRENCY,
      shipping_cents: parts.shippingCents,
      handling_cents: parts.handlingCents,
      bump: parts.bump,
      bump_cents: parts.bump ? parts.bumpCents : 0,
      total_cents: total,
      shipping_method: quote.methodId,
      shipping_name: quote.name,
      recipient,
      stripe_customer_id: customer,
      fulfilment_provider: printer.name,
    });

    const pi = await stripe.paymentIntents.create(
      {
        amount: total,
        currency: CURRENCY,
        customer,
        setup_future_usage: "off_session",
        allowed_payment_method_types: ["card"],
        receipt_email: lead.email,
        description: `${cfg.tripwire.name}: shipping${parts.bump ? ` + ${cfg.bump.name}` : ""}`,
        shipping: {
          name: recipient.name,
          phone: recipient.phone || undefined,
          address: { line1: recipient.line1, line2: recipient.line2 || undefined, city: recipient.city, state: recipient.state || undefined, postal_code: recipient.postalCode || undefined, country: recipient.countryCode },
        },
        metadata: { kind: "unlock_tripwire", order_id: order.id },
      },
      { idempotencyKey: `unlock-tripwire-${order.id}` },
    );
    await updateOrder(order.id, { payment_intent_id: pi.id });
    log("checkout_started", { order: order.id, payment: pi.id, cents: total, bump: parts.bump });
    return ok({ clientSecret: pi.client_secret, orderToken: order.token, totalCents: total });
  } catch (e) {
    log("checkout_failed", { lead: lead.id, error: errorText(e) }, "error");
    return fail("server", "Payment couldn't start. You haven't been charged. Try again in a moment.", 502);
  }
}
