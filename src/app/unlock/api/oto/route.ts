import { z } from "zod";
import { TokenSchema } from "@/unlock/address";
import { fail, ok, readBody, tooMany } from "@/unlock/http";
import { errorText, log } from "@/unlock/log";
import { CURRENCY, otoChargeable } from "@/unlock/money";
import { orderByToken, updateOrder, updateOrderIf } from "@/unlock/store";
import { settledOrder, settleOto } from "@/unlock/settle";
import { onAccount, stripe, Stripe } from "@/unlock/stripe";

// The one-click upsell. "accept" charges the card saved at the checkout, on the
// same artist's Stripe account, at the price copied onto the order, with no
// card details typed again. If the bank wants the buyer to approve it, the page
// shows the bank's check and then sends "confirmed".
// Accept, decline or a failed card all lead to the thank-you page.
// Stripe docs: payments/save-and-reuse (off_session + confirm, 402 on failure).

const Body = z.object({ orderToken: TokenSchema, action: z.enum(["accept", "decline", "confirmed"]) });

const DECLINED = "Your card didn't go through for this, so you haven't been charged for it. Your order and gift are safe.";

export async function POST(request: Request) {
  if (tooMany(request, "oto", 20)) return fail("slow_down", "Too many tries. Wait a few minutes and try again.", 429);
  const body = await readBody(request, Body);
  if (!body) return fail("bad_input", "That didn't come through. Try again.");
  const found = await orderByToken(body.orderToken);
  if (!found?.upsell || !found.stripe_account_id) return fail("no_order", "We couldn't find that order.", 404);
  const { order } = await settledOrder(found);
  const upsell = found.upsell;
  const account = found.stripe_account_id;
  if (order.status !== "paid") return fail("not_paid", "Your first payment hasn't come through yet.", 409);

  const next = `thanks?o=${order.token}`; // from /unlock/{slug}/offer, so it stays on that page's address

  if (body.action === "decline") {
    if (order.oto_status !== "accepted" && (await updateOrderIf(order.id, "oto_status", order.oto_status, { oto_status: "declined" }))) {
      log("oto_declined", { order: order.id });
    }
    return ok({ status: "declined", next });
  }

  if (body.action === "confirmed") {
    if (!order.oto_payment_intent_id) return ok({ status: order.oto_status, next });
    const after = await settleOto(order.oto_payment_intent_id, account);
    if (after.oto_status === "accepted") return ok({ status: "accepted", next });
    await updateOrder(order.id, { oto_status: "failed", oto_error: "not approved by the bank" });
    return ok({ status: "failed", message: DECLINED, next });
  }

  // accept
  if (order.oto_status === "accepted") return ok({ status: "accepted", next });
  if (!otoChargeable(order)) return ok({ status: order.oto_status, next });
  if (!order.payment_method_id) {
    log("oto_no_card", { order: order.id }, "error");
    return ok({ status: "failed", message: DECLINED, next });
  }

  try {
    const pi = await stripe().paymentIntents.create(
      {
        amount: upsell.cents,
        currency: CURRENCY,
        customer: order.stripe_customer_id,
        payment_method: order.payment_method_id,
        off_session: true,
        confirm: true,
        allowed_payment_method_types: ["card"],
        receipt_email: order.email,
        description: upsell.name,
        metadata: { kind: "unlock_oto", order_id: order.id },
      },
      // One upsell charge per order, however many times the button is pressed.
      onAccount(account, `unlock-oto-${order.id}`),
    );
    await updateOrder(order.id, { oto_payment_intent_id: pi.id, oto_cents: pi.amount });
    if (pi.status === "succeeded") {
      await settleOto(pi.id, account);
      return ok({ status: "accepted", next });
    }
    if (pi.status === "requires_action") {
      await updateOrder(order.id, { oto_status: "requires_action" });
      return ok({ status: "requires_action", clientSecret: pi.client_secret, paymentMethod: order.payment_method_id, next });
    }
    if (pi.status === "processing") return ok({ status: "processing", next });
    await updateOrder(order.id, { oto_status: "failed", oto_error: `status ${pi.status}` });
    return ok({ status: "failed", message: DECLINED, next });
  } catch (e) {
    if (e instanceof Stripe.errors.StripeCardError) {
      const pi = e.payment_intent;
      if (e.code === "authentication_required" && pi?.client_secret) {
        await updateOrder(order.id, { oto_status: "requires_action", oto_payment_intent_id: pi.id, oto_cents: pi.amount });
        return ok({ status: "requires_action", clientSecret: pi.client_secret, paymentMethod: order.payment_method_id, next });
      }
      await updateOrder(order.id, { oto_status: "failed", oto_error: errorText(e), oto_payment_intent_id: pi?.id ?? order.oto_payment_intent_id });
      log("oto_card_failed", { order: order.id, code: e.code, decline: e.decline_code }, "error");
      return ok({ status: "failed", message: DECLINED, next });
    }
    log("oto_failed", { order: order.id, error: errorText(e) }, "error");
    return fail("server", "Something went wrong. You haven't been charged for this. Try again, or skip it.", 502);
  }
}
