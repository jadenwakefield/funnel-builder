import "server-only";
import { getFulfilment } from "./fulfilment";
import { errorText, log } from "./log";
import { orderById, updateOrder, updateOrderIf, type Order } from "./store";
import { onAccount, stripe } from "./stripe";

// After a payment: mark the order paid, then make the printer's order if
// something is being posted. Called by the pages after checkout and by Stripe's
// Connect webhook, so it must be safe to run many times, even at the same
// moment. Stripe is asked for the payment's real state each time, on the
// artist's account; nothing from the browser is trusted.

// notCharged: Stripe itself says no money moved. Not the opposite of paid: a
// payment can still be processing, or Stripe may not have answered.
export type Settled = { order: Order; paid: boolean; notCharged: boolean; fulfilmentOk: boolean };

const sent = (o: Order) => o.fulfilment_status === "created" || o.fulfilment_status === "none";

async function find(paymentIntentId: string, account: string, kind: "unlock_order" | "unlock_oto") {
  const pi = await stripe().paymentIntents.retrieve(paymentIntentId, {}, onAccount(account));
  if (pi.metadata.kind !== kind) throw new Error(`payment ${pi.id} isn't an ${kind}`);
  const order = await orderById(pi.metadata.order_id ?? "");
  // The account must match too: an artist controls the metadata on their own
  // payments, so metadata alone must never settle another artist's order.
  if (!order || order.stripe_account_id !== account) throw new Error(`payment ${pi.id} doesn't match an order`);
  return { pi, order };
}

export async function settleOrder(paymentIntentId: string, account: string): Promise<Settled> {
  const { pi, order } = await find(paymentIntentId, account, "unlock_order");
  if (order.payment_intent_id !== pi.id) throw new Error(`payment ${pi.id} doesn't match an order`);
  if (pi.status !== "succeeded") {
    const notCharged = pi.status !== "processing" && pi.status !== "requires_capture";
    return { order, paid: false, notCharged, fulfilmentOk: false };
  }

  if (pi.amount_received !== order.total_cents || pi.currency !== order.currency) {
    // Money was taken either way, so the order still goes ahead; flag it to check.
    log("amount_mismatch", { order: order.id, expected: order.total_cents, received: pi.amount_received }, "error");
  }
  const paymentMethod = typeof pi.payment_method === "string" ? pi.payment_method : (pi.payment_method?.id ?? null);
  if (order.status !== "paid") {
    if (await updateOrderIf(order.id, "status", "pending_payment", { status: "paid", paid_at: new Date().toISOString(), payment_method_id: paymentMethod })) {
      log("order_paid", { order: order.id, payment: pi.id, cents: pi.amount_received });
    }
  }

  let fulfilmentOk = sent(order);
  if (!fulfilmentOk) {
    try {
      const printer = getFulfilment();
      if (printer.name !== order.fulfilment_provider) throw new Error(`order was priced with ${order.fulfilment_provider} but the printer is now ${printer.name}`);
      if (!order.recipient || !order.shipping_method) throw new Error("order has no address");
      const made = await printer.createOrder({
        externalId: order.id.replace(/-/g, ""), // 32 characters, Printful's limit
        recipient: order.recipient,
        items: order.items.filter((i) => i.kind === "physical").map((i) => ({ ref: i.printful_variant_id ?? i.id, quantity: 1 })),
        shippingMethod: order.shipping_method,
      });
      await updateOrder(order.id, { fulfilment_status: "created", fulfilment_order_id: made.id, fulfilment_error: null, fulfilment_attempts: order.fulfilment_attempts + 1 });
      log("fulfilment_created", { order: order.id, provider: printer.name, printerOrder: made.id, printerStatus: made.status });
      fulfilmentOk = true;
    } catch (e) {
      // The paid order stays in the table with the reason. Stripe's webhook
      // sees the failure and retries for up to 3 days.
      await updateOrder(order.id, { fulfilment_status: "failed", fulfilment_error: errorText(e), fulfilment_attempts: order.fulfilment_attempts + 1 });
      log("fulfilment_failed", { order: order.id, error: errorText(e) }, "error");
    }
  }
  return { order: (await orderById(order.id)) ?? order, paid: true, notCharged: false, fulfilmentOk };
}

// For the pages after checkout: the order, settled if it still needs it.
export async function settledOrder(order: Order): Promise<{ order: Order; notCharged: boolean }> {
  if (order.status === "paid" && sent(order)) return { order, notCharged: false };
  if (!order.payment_intent_id || !order.stripe_account_id) return { order, notCharged: order.status !== "paid" };
  try {
    return await settleOrder(order.payment_intent_id, order.stripe_account_id);
  } catch (e) {
    log("settle_on_page_failed", { order: order.id, error: errorText(e) }, "error");
    return { order, notCharged: false };
  }
}

// The one-click upsell, once Stripe says it's paid.
export async function settleOto(paymentIntentId: string, account: string): Promise<Order> {
  const { pi, order } = await find(paymentIntentId, account, "unlock_oto");
  if (pi.status !== "succeeded" || order.oto_status === "accepted") return order;
  const won = await updateOrderIf(order.id, "oto_status", order.oto_status, { oto_status: "accepted", oto_payment_intent_id: pi.id, oto_cents: pi.amount_received, oto_error: null });
  if (won) log("oto_paid", { order: order.id, payment: pi.id, cents: pi.amount_received });
  return (await orderById(order.id)) ?? order;
}
