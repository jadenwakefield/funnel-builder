"use client";

import * as Checkbox from "@radix-ui/react-checkbox";
import { AddressElement, Elements, PaymentElement, useElements, useStripe } from "@stripe/react-stripe-js";
import type { StripeAddressElementChangeEvent, StripeElementsOptions } from "@stripe/stripe-js";
import { Check } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import type { PublicConfig } from "../config";
import { formatMoney } from "../money";
import { btn, Card, Notice } from "./parts";
import { TrackOnce, track } from "./Pixel";
import { appearance, getStripeJs } from "./stripeClient";

// Step 3: "I'll cover the item, you cover shipping." Stripe's Address and
// Payment Elements in deferred mode (no payment exists until Pay is pressed).
// Shipping is the printer's live price for the address typed; the server
// works it all out again before charging. The card is saved for the one-click
// upsell (setupFutureUsage off_session, matching the server's payment).

type Address = { name: string; line1: string; line2: string; city: string; state: string; postalCode: string; country: string; phone: string };
type Quote = { shippingCents: number; shippingName: string };

export function Checkout({ pub, leadToken }: { pub: PublicConfig; leadToken: string }) {
  const [quote, setQuote] = useState<Quote | null>(null);
  const [bump, setBump] = useState(false);
  const total = quote ? quote.shippingCents + pub.tripwire.handlingCents + (bump ? pub.bump.priceCents : 0) : null;

  const options = useMemo<StripeElementsOptions>(
    () => ({
      mode: "payment",
      amount: Math.max(total ?? 100, 50),
      currency: "usd",
      setupFutureUsage: "off_session",
      allowedPaymentMethodTypes: ["card"],
      appearance,
    }),
    [total],
  );

  return (
    <Elements stripe={getStripeJs(pub.publishableKey)} options={options}>
      <TrackOnce event="InitiateCheckout" params={{ content_name: pub.tripwire.name, currency: "USD" }} />
      <Form pub={pub} leadToken={leadToken} quote={quote} setQuote={setQuote} bump={bump} setBump={setBump} total={total} />
    </Elements>
  );
}

function Form(p: {
  pub: PublicConfig;
  leadToken: string;
  quote: Quote | null;
  setQuote: (q: Quote | null) => void;
  bump: boolean;
  setBump: (b: boolean) => void;
  total: number | null;
}) {
  const { pub, leadToken, quote, setQuote, bump, setBump, total } = p;
  const stripe = useStripe();
  const elements = useElements();
  const [address, setAddress] = useState<Address | null>(null);
  const [quoting, setQuoting] = useState(false);
  const [paying, setPaying] = useState(false);
  const [error, setError] = useState("");
  const addressKey = address ? JSON.stringify(address) : "";

  const onAddress = (e: StripeAddressElementChangeEvent) => {
    if (!e.complete) return setAddress(null);
    const a = e.value.address;
    setAddress({ name: e.value.name, line1: a.line1, line2: a.line2 ?? "", city: a.city, state: a.state ?? "", postalCode: a.postal_code ?? "", country: a.country, phone: e.value.phone ?? "" });
  };

  // Live shipping for the address, once it's complete (and again if it changes).
  useEffect(() => {
    if (!addressKey) {
      setQuote(null);
      return;
    }
    const ctl = new AbortController();
    const t = setTimeout(async () => {
      setQuoting(true);
      setError("");
      try {
        const res = await fetch("/unlock/api/quote", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ leadToken, address: JSON.parse(addressKey) }), signal: ctl.signal });
        const data = await res.json();
        if (!res.ok) throw new Error(data?.error?.message ?? "We couldn't work out shipping.");
        setQuote({ shippingCents: data.shippingCents, shippingName: data.shippingName });
      } catch (err) {
        if (ctl.signal.aborted) return;
        setQuote(null);
        setError(err instanceof Error ? err.message : "We couldn't work out shipping.");
      } finally {
        if (!ctl.signal.aborted) setQuoting(false);
      }
    }, 400);
    return () => {
      clearTimeout(t);
      ctl.abort();
    };
  }, [addressKey, leadToken, setQuote]);

  async function pay(e: React.FormEvent) {
    e.preventDefault();
    if (!stripe || !elements || !address || total === null) return;
    setPaying(true);
    setError("");
    try {
      const { error: invalid } = await elements.submit();
      if (invalid) throw new Error(invalid.message ?? "Check your details.");

      const res = await fetch("/unlock/api/checkout", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ leadToken, address, bump, expectedTotal: total }),
      });
      const data = await res.json();
      if (res.status === 409 && data.shippingCents !== undefined) {
        setQuote({ shippingCents: data.shippingCents, shippingName: data.shippingName });
        throw new Error(data.error.message);
      }
      if (!res.ok) throw new Error(data?.error?.message ?? "Payment couldn't start. You haven't been charged.");

      const next = `/unlock/offer?o=${encodeURIComponent(data.orderToken)}`;
      const { error: declined, paymentIntent } = await stripe.confirmPayment({
        elements,
        clientSecret: data.clientSecret,
        confirmParams: { return_url: `${window.location.origin}${next}` },
        redirect: "if_required",
      });
      if (declined) throw new Error(declined.message ?? "Your card didn't go through. You haven't been charged.");
      if (paymentIntent && (paymentIntent.status === "succeeded" || paymentIntent.status === "processing")) {
        track("Purchase", { value: total / 100, currency: "USD", content_name: pub.tripwire.name }, `purchase-${data.orderToken}`);
        if (bump) track("BumpPurchase", { value: pub.bump.priceCents / 100, currency: "USD", content_name: pub.bump.name }, `bump-${data.orderToken}`);
        // eslint-disable-next-line @next/next/no-location-assign-relative-destination -- a full load per step: fresh server state and a Pixel PageView each page
        window.location.assign(next);
        return;
      }
      throw new Error("Your payment didn't finish. You haven't been charged. Try again.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong. You haven't been charged.");
      setPaying(false);
    }
  }

  return (
    <form onSubmit={pay} className="space-y-4">
      <Card className="space-y-3">
        <h2 className="text-lg font-semibold text-white">Where should we send it?</h2>
        <AddressElement options={{ mode: "shipping", fields: { phone: "always" }, validation: { phone: { required: "never" } } }} onChange={onAddress} />
      </Card>

      <Card className="space-y-3">
        <Checkbox.Root
          id="unlock-bump"
          checked={bump}
          onCheckedChange={(v) => setBump(v === true)}
          className="flex w-full items-start gap-3 rounded-xl border-2 border-dashed border-[#d4a83a]/60 bg-[#d4a83a]/5 p-4 text-left data-[state=checked]:border-solid data-[state=checked]:border-[#d4a83a] focus-visible:outline-2 focus-visible:outline-[#d4a83a]"
        >
          <span className="mt-0.5 grid size-5 shrink-0 place-items-center rounded border border-[#d4a83a] bg-zinc-900">
            <Checkbox.Indicator>
              <Check className="size-4 text-[#d4a83a]" aria-hidden />
            </Checkbox.Indicator>
          </span>
          <span>
            <span className="block font-semibold text-white">
              Yes, add {pub.bump.name} for {formatMoney(pub.bump.priceCents)}
            </span>
            {pub.bump.description && <span className="mt-1 block text-sm text-zinc-400">{pub.bump.description}</span>}
          </span>
        </Checkbox.Root>
      </Card>

      <Card className="space-y-3">
        <h2 className="text-lg font-semibold text-white">Payment</h2>
        <PaymentElement options={{ layout: "tabs" }} />
      </Card>

      <Card>
        <dl className="space-y-2 text-sm">
          <div className="flex justify-between">
            <dt className="text-zinc-400">{pub.tripwire.name}</dt>
            <dd className="text-emerald-300">Free</dd>
          </div>
          <div className="flex justify-between">
            <dt className="text-zinc-400">Shipping & handling{quote ? ` (${quote.shippingName})` : ""}</dt>
            <dd>{quote ? formatMoney(quote.shippingCents + pub.tripwire.handlingCents) : quoting ? "Working it out…" : "Enter your address"}</dd>
          </div>
          {bump && (
            <div className="flex justify-between">
              <dt className="text-zinc-400">{pub.bump.name}</dt>
              <dd>{formatMoney(pub.bump.priceCents)}</dd>
            </div>
          )}
          <div className="flex justify-between border-t border-zinc-800 pt-2 text-base font-semibold text-white">
            <dt>Total</dt>
            <dd>{total === null ? "—" : formatMoney(total)}</dd>
          </div>
        </dl>
      </Card>

      {error && <Notice tone="error">{error}</Notice>}
      <button type="submit" className={btn} disabled={!stripe || total === null || quoting || paying}>
        {paying ? "Paying…" : total === null ? "Enter your address" : `Pay ${formatMoney(total)}`}
      </button>
      <p className="text-center text-xs text-zinc-500">Secure payment by Stripe. Your card is saved with Stripe so any extra you choose next is one click.</p>
    </form>
  );
}
