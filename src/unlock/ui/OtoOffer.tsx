"use client";

import { useState } from "react";
import type { PublicConfig } from "../config";
import { formatMoney } from "../money";
import { btn, Notice } from "./parts";
import { TrackOnce, track } from "./Pixel";
import { getStripeJs } from "./stripeClient";

// Step 4: one click charges the card saved at step 3. If the bank asks for
// a check, Stripe shows it here, then the server confirms. Accept, decline
// or a failed card all go on to the thank-you page.

type Reply = { status?: string; next?: string; message?: string; clientSecret?: string; paymentMethod?: string; error?: { message: string } };

export function OtoOffer({ pub, orderToken }: { pub: PublicConfig; orderToken: string }) {
  const [busy, setBusy] = useState<"" | "accept" | "decline">("");
  const [message, setMessage] = useState("");
  const [next, setNext] = useState("");

  const post = async (action: "accept" | "decline" | "confirmed"): Promise<Reply> => {
    const res = await fetch("/unlock/api/oto", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ orderToken, action }) });
    const data = (await res.json()) as Reply;
    if (!res.ok) throw new Error(data.error?.message ?? "Something went wrong. You haven't been charged for this.");
    return data;
  };

  const done = (r: Reply) => {
    if (r.status === "accepted") track("UpsellPurchase", { value: pub.oto.priceCents / 100, currency: "USD", content_name: pub.oto.name }, `oto-${orderToken}`);
    if (r.status === "failed" && r.message) {
      setMessage(r.message);
      setNext(r.next ?? "");
      setBusy("");
      return;
    }
    go(r.next ?? `/unlock/thanks?o=${orderToken}`);
  };

  // A full load per step: fresh server state, and a Pixel PageView each page.
  const go = (to: string) => window.location.assign(to);

  async function accept() {
    setBusy("accept");
    setMessage("");
    try {
      let r = await post("accept");
      if (r.status === "requires_action" && r.clientSecret) {
        const stripe = await getStripeJs(pub.publishableKey);
        if (!stripe) throw new Error("Payments didn't load. Check your connection.");
        await stripe.confirmCardPayment(r.clientSecret, { payment_method: r.paymentMethod });
        r = await post("confirmed");
      }
      done(r);
    } catch (err) {
      setMessage(err instanceof Error ? err.message : "Something went wrong. You haven't been charged for this.");
      setBusy("");
    }
  }

  async function decline() {
    setBusy("decline");
    try {
      const r = await post("decline");
      track("UpsellDecline", { content_name: pub.oto.name });
      done(r);
    } catch {
      go(`/unlock/thanks?o=${orderToken}`);
    }
  }

  return (
    <div className="space-y-4">
      <TrackOnce event="UpsellView" params={{ content_name: pub.oto.name, value: pub.oto.priceCents / 100, currency: "USD" }} />
      {message && <Notice tone="error">{message}</Notice>}
      {next ? (
        <a href={next} className={btn}>
          Continue
        </a>
      ) : (
        <>
          <button type="button" className={btn} onClick={accept} disabled={!!busy}>
            {busy === "accept" ? "Adding…" : `Yes, add it for ${formatMoney(pub.oto.priceCents)}`}
          </button>
          <p className="text-center text-xs text-zinc-500">One click. Charged to the card you just used. No need to type it again.</p>
          <button type="button" onClick={decline} disabled={!!busy} className="w-full py-2 text-sm text-zinc-400 underline underline-offset-4 hover:text-zinc-200 disabled:opacity-50">
            {busy === "decline" ? "One moment…" : "No thanks, I'll skip this"}
          </button>
        </>
      )}
    </div>
  );
}
