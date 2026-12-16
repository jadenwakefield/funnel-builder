import "server-only";
import type { UnlockConfig } from "./config";
import { getFulfilment } from "./fulfilment";
import { kitTag, TAGS } from "./kit";
import { errorText, log } from "./log";
import { orderById, updateOrder, updateOrderIf, type Order } from "./store";
import { stripeFor } from "./stripe";

// After a payment: mark the order paid, make the printer's order, tag in Kit.
// Called by the offer page (the buyer arriving after paying), the thank-you
// page, and Stripe's webhook, so it must be safe to run many times, even at
// the same moment. Stripe is asked for the payment's real state each time;
// nothing from the browser is trusted.

export type Settled = { order: Order; paid: boolean; fulfilmentOk: boolean };

export async function settleTripwire(cfg: UnlockConfig, paymentIntentId: string): Promise<Settled> {
  const pi = await stripeFor(cfg).paymentIntents.retrieve(paymentIntentId);
  if (pi.metadata.kind !== "unlock_tripwire") throw new Error(`payment ${pi.id} isn't an unlock tripwire`);
  const order = await orderById(pi.metadata.order_id ?? "");
  if (!order || order.payment_intent_id !== pi.id) throw new Error(`payment ${pi.id} doesn't match an order`);
  if (pi.status !== "succeeded") return { order, paid: false, fulfilmentOk: false };

  if (pi.amount_received !== order.total_cents || pi.currency !== order.currency) {
    // Money was taken either way, so the order still goes ahead; flag it to check.
    log("amount_mismatch", { order: order.id, expected: order.total_cents, received: pi.amount_received }, "error");
  }
  const paymentMethod = typeof pi.payment_method === "string" ? pi.payment_method : (pi.payment_method?.id ?? null);
  if (order.status !== "paid") {
    if (await updateOrderIf(order.id, "status", "pending_payment", { status: "paid", paid_at: new Date().toISOString(), payment_method_id: paymentMethod })) {
      log("tripwire_paid", { order: order.id, payment: pi.id, cents: pi.amount_received });
    }
  }

  let fulfilmentOk = order.fulfilment_status === "created";
  if (!fulfilmentOk) {
    const printer = getFulfilment(cfg);
    try {
      if (printer.name !== order.fulfilment_provider) {
        throw new Error(`order was priced with ${order.fulfilment_provider} but the printer is now ${printer.name}`);
      }
      const made = await printer.createOrder({
        externalId: order.id.replace(/-/g, ""), // 32 characters, Printful's limit
        recipient: order.recipient,
        items: [{ ref: cfg.tripwire.syncVariantId, quantity: 1 }],
        shippingMethod: order.shipping_method,
      });
      await updateOrder(order.id, { fulfilment_status: "created", fulfilment_order_id: made.id, fulfilment_error: null, fulfilment_attempts: order.fulfilment_attempts + 1 });
      log("fulfilment_created", { order: order.id, provider: printer.name, printerOrder: made.id, printerStatus: made.status });
      fulfilmentOk = true;
    } catch (e) {
      // The paid order stays in the table with the reason. Stripe's webhook
      // sees the failure and retries for up to 3 days; Jaden can also resend
      // the event from Stripe (docs/UNLOCK.md).
      await updateOrder(order.id, { fulfilment_status: "failed", fulfilment_error: errorText(e), fulfilment_attempts: order.fulfilment_attempts + 1 });
      log("fulfilment_failed", { order: order.id, provider: printer.name, error: errorText(e) }, "error");
    }
  }

  if (await updateOrderIf(order.id, "kit_tagged", false, { kit_tagged: true })) {
    try {
      await kitTag(cfg.kitApiKey, order.email, order.bump ? [TAGS.tripwire, TAGS.bump] : [TAGS.tripwire]);
    } catch (e) {
      log("kit_failed", { order: order.id, step: "tripwire", error: errorText(e) }, "error");
      await updateOrder(order.id, { kit_tagged: false }); // let the next run try again
    }
  }

  return { order: (await orderById(order.id)) ?? order, paid: true, fulfilmentOk };
}

// The one-click upsell, once Stripe says it's paid.
export async function settleOto(cfg: UnlockConfig, paymentIntentId: string): Promise<Order | null> {
  const pi = await stripeFor(cfg).paymentIntents.retrieve(paymentIntentId);
  if (pi.metadata.kind !== "unlock_oto") throw new Error(`payment ${pi.id} isn't an unlock upsell`);
  const order = await orderById(pi.metadata.order_id ?? "");
  if (!order) throw new Error(`payment ${pi.id} doesn't match an order`);
  if (pi.status !== "succeeded" || order.oto_status === "accepted") return order;

  const won = await updateOrderIf(order.id, "oto_status", order.oto_status, {
    oto_status: "accepted",
    oto_payment_intent_id: pi.id,
    oto_cents: pi.amount_received,
    oto_error: null,
  });
  if (won) {
    log("oto_paid", { order: order.id, payment: pi.id, cents: pi.amount_received });
    await kitTag(cfg.kitApiKey, order.email, [TAGS.oto]).catch((e) => log("kit_failed", { order: order.id, step: "oto", error: errorText(e) }, "error"));
  }
  return orderById(order.id);
}
