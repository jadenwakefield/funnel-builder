import { forgetStripe, saveStripeStatus } from "@/lib/connect/store";
import { ACCOUNT_ID } from "@/lib/connect/status";
import { accountStatus, platformStripe, type Stripe } from "@/lib/connect/stripe";
import { log } from "@/unlock/log";
import { settleOrder, settleOto } from "@/unlock/settle";

// Stripe calls this for events on artists' own accounts (Webhooks > Add
// destination > Events from "Connected accounts"; signing secret in
// STRIPE_CONNECT_WEBHOOK_SECRET). event.account says whose account it is.
//   account.updated                   → save charges_enabled / details_submitted
//   account.application.deauthorized  → the artist removed Jaden's platform
//                                       in their Stripe Dashboard: forget it
//   payment_intent.succeeded          → the safety net for unlock pages: if the
//                                       buyer closes the tab, the order is still
//                                       marked paid and sent to the printer. A
//                                       500 makes Stripe retry for up to 3 days.
//   payment_intent.payment_failed     → logged
// Raw body for the signature check.

export async function POST(request: Request) {
  const secret = (process.env.STRIPE_CONNECT_WEBHOOK_SECRET ?? "").trim();
  const platform = platformStripe();
  if (!secret || !platform.ok) return new Response("Not set up", { status: 503 });

  let event: Stripe.Event;
  try {
    event = platform.stripe.webhooks.constructEvent(await request.text(), request.headers.get("stripe-signature") ?? "", secret);
  } catch {
    console.error(JSON.stringify({ scope: "connect", event: "webhook_bad_signature" }));
    return new Response("Bad signature", { status: 400 });
  }

  try {
    if (event.type === "account.updated") {
      const account = event.data.object;
      const id = event.account ?? account.id;
      if (ACCOUNT_ID.test(id)) await saveStripeStatus(id, accountStatus(account));
    } else if (event.type === "account.application.deauthorized") {
      if (event.account && ACCOUNT_ID.test(event.account)) await forgetStripe({ accountId: event.account });
    } else if (event.type === "payment_intent.succeeded" && event.account) {
      const pi = event.data.object;
      if (pi.metadata.kind === "unlock_order") {
        const r = await settleOrder(pi.id, event.account);
        if (!r.fulfilmentOk) return new Response("Paid, printer order not made yet: retry", { status: 500 });
      } else if (pi.metadata.kind === "unlock_oto") {
        await settleOto(pi.id, event.account);
      }
    } else if (event.type === "payment_intent.payment_failed") {
      const pi = event.data.object;
      if (pi.metadata.kind?.startsWith("unlock_")) log("payment_failed", { payment: pi.id, kind: pi.metadata.kind, order: pi.metadata.order_id, code: pi.last_payment_error?.code, decline: pi.last_payment_error?.decline_code });
    }
  } catch (e) {
    console.error(JSON.stringify({ scope: "connect", event: "webhook_failed", id: event.id, type: event.type, message: (e as Error).message }));
    return new Response("Failed: retry", { status: 500 });
  }
  return new Response(null, { status: 200 });
}
