import { z } from "zod";
import { AddressSchema, TokenSchema, toRecipient } from "@/unlock/address";
import { pageById } from "@/unlock/config";
import { buildCart, orderUpsell } from "@/unlock/flow";
import { getFulfilment, type Recipient, type ShippingQuote } from "@/unlock/fulfilment";
import { fail, ok, readBody, tooMany } from "@/unlock/http";
import { errorText, log } from "@/unlock/log";
import { CURRENCY, formatMoney, orderTotal } from "@/unlock/money";
import { insertOrder, lastCustomerId, leadByToken, recentOrderCount, updateOrder } from "@/unlock/store";
import { onAccount, stripe } from "@/unlock/stripe";

// The buyer presses Pay: work out the price here (add-ons, plus live shipping
// and handling if something is posted), write the order BEFORE any money
// moves, then make the Stripe payment on the artist's own account for the page
// to confirm. The card is saved only when there's a one-click upsell to come.
// Stripe docs: payments/advanced/save-during-payment, connect/direct-charges.

const Body = z.object({
  leadToken: TokenSchema,
  address: AddressSchema.nullable(),
  bumpIds: z.array(z.uuid()).max(3),
  expectedTotal: z.number().int().positive(), // what the buyer was shown
});

export async function POST(request: Request) {
  if (tooMany(request, "checkout", 10)) return fail("slow_down", "Too many tries. Wait a few minutes and try again.", 429);
  const body = await readBody(request, Body);
  if (!body) return fail("bad_input", "Check your details and try again.");
  const lead = await leadByToken(body.leadToken);
  const page = lead && (await pageById(lead.funnel_id));
  if (!lead || !page) return fail("no_lead", "Start again from the beginning.", 404);
  const cart = buildCart(page.plan, body.bumpIds);
  if (!cart || !page.pay) return fail("changed", "This offer just changed. Reload the page. You haven't been charged.", 409);

  // Card-testing guard: a handful of tries an hour per person is plenty.
  const tries = await recentOrderCount(lead.id, 60 * 60_000);
  if (tries >= 8) {
    log("checkout_limited", { lead: lead.id, tries }, "error");
    return fail("slow_down", "Too many tries. Wait an hour and try again, or use a different card.", 429);
  }

  let recipient: Recipient | null = null;
  let quote: ShippingQuote | null = null;
  let provider: string | null = null;
  if (cart.needsShipping) {
    if (!body.address) return fail("bad_input", "Add your address and try again.");
    recipient = toRecipient(body.address, lead.email);
    try {
      const printer = getFulfilment();
      provider = printer.name;
      quote = await printer.quoteShipping(recipient, cart.items.filter((i) => i.kind === "physical").map((i) => ({ ref: i.printful_variant_id ?? i.id, quantity: 1 })));
    } catch (e) {
      log("quote_failed", { lead: lead.id, country: body.address.country, error: errorText(e) }, "error");
      return fail("no_shipping", "We couldn't work out shipping to that address. Check it and try again.", 422);
    }
  }

  const shippingCents = quote?.cents ?? 0;
  const total = orderTotal({ shippingCents, handlingCents: cart.handlingCents, itemsCents: cart.itemsCents });
  if (total !== body.expectedTotal) {
    // Never charge an amount the buyer wasn't shown. The page shows the new
    // total if only shipping moved, or asks for a reload.
    log("price_changed", { lead: lead.id, shown: body.expectedTotal, now: total });
    return Response.json(
      { error: { code: "price_changed", message: `The price just changed. The total is now ${formatMoney(total)}. You haven't been charged.` }, totalCents: total, shipping: quote && { shippingCents, shippingName: quote.name } },
      { status: 409, headers: { "cache-control": "no-store" } },
    );
  }
  if (total < 50) return fail("too_small", "This order is too small to pay by card.", 422);

  const { account } = page.pay;
  const upsell = page.plan.upsell;
  try {
    const customer =
      (await lastCustomerId(lead.id, account)) ??
      (await stripe().customers.create({ email: lead.email, metadata: { unlock_lead_id: lead.id } }, onAccount(account, `unlock-customer-${lead.id}`))).id;

    // The order record, before the charge.
    const order = await insertOrder({
      lead_id: lead.id,
      funnel_id: page.id,
      artist_id: page.artistId,
      stripe_account_id: account,
      email: lead.email,
      currency: CURRENCY,
      shipping_cents: shippingCents,
      handling_cents: cart.handlingCents,
      items: cart.items,
      items_cents: cart.itemsCents,
      upsell: upsell && orderUpsell(upsell),
      total_cents: total,
      shipping_method: quote?.methodId ?? null,
      shipping_name: quote?.name ?? null,
      recipient,
      stripe_customer_id: customer,
      fulfilment_provider: provider,
      fulfilment_status: cart.needsShipping ? "pending" : "none",
    });

    const pi = await stripe().paymentIntents.create(
      {
        amount: total,
        currency: CURRENCY,
        customer,
        ...(upsell ? { setup_future_usage: "off_session" as const } : {}),
        allowed_payment_method_types: ["card"],
        receipt_email: lead.email,
        description: cart.items.map((i) => (i.role === "free" ? `${i.name} (shipping)` : i.name)).join(" + "),
        // No `shipping` here: the page's Address Element sends it when the
        // buyer confirms, and Stripe refuses a client change to shipping set
        // with the secret key. The printer uses order.recipient, saved above.
        metadata: { kind: "unlock_order", order_id: order.id },
      },
      onAccount(account, `unlock-order-${order.id}`),
    );
    await updateOrder(order.id, { payment_intent_id: pi.id });
    log("checkout_started", { order: order.id, payment: pi.id, cents: total, items: cart.items.length });
    return ok({ clientSecret: pi.client_secret, orderToken: order.token });
  } catch (e) {
    log("checkout_failed", { lead: lead.id, error: errorText(e) }, "error");
    return fail("server", "Payment couldn't start. You haven't been charged. Try again in a moment.", 502);
  }
}
