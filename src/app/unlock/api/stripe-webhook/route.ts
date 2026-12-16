import { getConfig } from "@/unlock/config";
import { errorText, log } from "@/unlock/log";
import { settleOto, settleTripwire } from "@/unlock/settle";
import { stripeFor, type Stripe } from "@/unlock/stripe";

// Stripe calls this after every payment (Developers > Webhooks, events
// payment_intent.succeeded and payment_intent.payment_failed). It's the
// safety net: if the buyer closes the tab before the next page loads, the
// order is still marked paid and sent to the printer from here.
// A 500 makes Stripe try again (for up to 3 days), so a Printful outage
// sorts itself out once Printful is back.
// The signature check needs the raw body exactly as sent (request.text()).

export async function POST(request: Request) {
  const cfg = getConfig();
  if (!cfg || !cfg.stripe.webhookSecret) return new Response("Not set up", { status: 503 });

  let event: Stripe.Event;
  try {
    event = stripeFor(cfg).webhooks.constructEvent(await request.text(), request.headers.get("stripe-signature") ?? "", cfg.stripe.webhookSecret);
  } catch {
    log("webhook_bad_signature", {}, "error");
    return new Response("Bad signature", { status: 400 });
  }

  try {
    if (event.type === "payment_intent.succeeded") {
      const pi = event.data.object;
      if (pi.metadata.kind === "unlock_tripwire") {
        const r = await settleTripwire(cfg, pi.id);
        if (!r.fulfilmentOk) return new Response("Paid, printer order not made yet: retry", { status: 500 });
      } else if (pi.metadata.kind === "unlock_oto") {
        await settleOto(cfg, pi.id);
      }
    } else if (event.type === "payment_intent.payment_failed") {
      const pi = event.data.object;
      if (pi.metadata.kind?.startsWith("unlock_")) {
        log("payment_failed", { payment: pi.id, kind: pi.metadata.kind, order: pi.metadata.order_id, code: pi.last_payment_error?.code, decline: pi.last_payment_error?.decline_code });
      }
    }
  } catch (e) {
    log("webhook_failed", { event: event.id, type: event.type, error: errorText(e) }, "error");
    return new Response("Failed: retry", { status: 500 });
  }
  return new Response(null, { status: 200 });
}
