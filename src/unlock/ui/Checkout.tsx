"use client";

import * as Checkbox from "@radix-ui/react-checkbox";
import { AddressElement, Elements, PaymentElement, useElements, useStripe } from "@stripe/react-stripe-js";
import type { StripeAddressElementChangeEvent, StripeElementsOptions } from "@stripe/stripe-js";
import { Check } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import type { Pay, PublicOffer, PublicPage } from "../config";
import { formatMoney } from "../money";
import { btn, Card, Notice } from "./parts";
import { TrackOnce, track } from "./Pixel";
import { appearance, getStripeJs } from "./stripeClient";

// The checkout: a free physical item (the fan covers shipping), paid add-ons,
// or both. Stripe's Address and Payment Elements in deferred mode (no payment
// exists until Pay is pressed). The address shows only when something is
// posted; shipping is the printer's live price for it. The server works the
// total out again before charging. The card is saved only if there's a
// one-click upsell to come (matching the server's payment).

type Address = { name: string; line1: string; line2: string; city: string; state: string; postalCode: string; country: string; phone: string };
type Quote = { shippingCents: number; shippingName: string };

type Props = { pub: PublicPage; pay: Pay; leadToken: string };

export function Checkout({ pub, pay, leadToken }: Props) {
  const [quote, setQuote] = useState<Quote | null>(null);
  const [picked, setPicked] = useState<string[]>([]);
  const items: PublicOffer[] = [...(pub.item ? [pub.item] : []), ...pub.bumps.filter((b) => picked.includes(b.id))];
  const needsShipping = items.some((i) => i.kind === "physical");
  const handling = items.reduce((n, i) => n + (i.kind === "physical" ? i.handling_cents : 0), 0);
  const addOns = pub.bumps.filter((b) => picked.includes(b.id)).reduce((n, b) => n + b.price_cents, 0);
  const total = !items.length || (needsShipping && !quote) ? null : (needsShipping ? quote!.shippingCents : 0) + handling + addOns;
  const saveCard = !!pub.upsell;

  const options = useMemo<StripeElementsOptions>(
    () => ({
      mode: "payment",
      amount: Math.max(total ?? 100, 50),
      currency: "usd",
      ...(saveCard ? { setupFutureUsage: "off_session" as const } : {}),
      allowedPaymentMethodTypes: ["card"],
      appearance,
    }),
    [total, saveCard],
  );

  return (
    <Elements stripe={getStripeJs(pay)} options={options}>
      <TrackOnce event="InitiateCheckout" params={{ content_name: pub.item?.name ?? pub.bumps[0]?.name, currency: "USD" }} />
      <Form pub={pub} leadToken={leadToken} quote={quote} setQuote={setQuote} picked={picked} setPicked={setPicked} needsShipping={needsShipping} handling={handling} total={total} />
    </Elements>
  );
}

function Form(p: {
  pub: PublicPage;
  leadToken: string;
  quote: Quote | null;
  setQuote: (q: Quote | null) => void;
  picked: string[];
  setPicked: (ids: string[]) => void;
  needsShipping: boolean;
  handling: number;
  total: number | null;
}) {
  const { pub, leadToken, quote, setQuote, picked, setPicked, needsShipping, handling, total } = p;
  const stripe = useStripe();
  const elements = useElements();
  const [address, setAddress] = useState<Address | null>(null);
  const [quoting, setQuoting] = useState(false);
  const [paying, setPaying] = useState(false);
  const [error, setError] = useState("");
  // Ask for shipping again only when the address or the posted items change.
  const postedIds = pub.bumps.filter((b) => b.kind === "physical" && picked.includes(b.id)).map((b) => b.id);
  const quoteKey = address && needsShipping ? JSON.stringify({ leadToken, address, bumpIds: postedIds }) : "";
  const nothingYet = !pub.item && !picked.length;

  const onAddress = (e: StripeAddressElementChangeEvent) => {
    if (!e.complete) return setAddress(null);
    const a = e.value.address;
    setAddress({ name: e.value.name, line1: a.line1, line2: a.line2 ?? "", city: a.city, state: a.state ?? "", postalCode: a.postal_code ?? "", country: a.country, phone: e.value.phone ?? "" });
  };

  // Live shipping, once the address is complete.
  useEffect(() => {
    setQuote(null);
    if (!quoteKey) return;
    const ctl = new AbortController();
    const t = setTimeout(async () => {
      setQuoting(true);
      setError("");
      try {
        const res = await fetch("/unlock/api/quote", { method: "POST", headers: { "content-type": "application/json" }, body: quoteKey, signal: ctl.signal });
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
  }, [quoteKey, setQuote]);

  async function pay(e: React.FormEvent) {
    e.preventDefault();
    if (!stripe || !elements || total === null || (needsShipping && !address)) return;
    setPaying(true);
    setError("");
    try {
      const { error: invalid } = await elements.submit();
      if (invalid) throw new Error(invalid.message ?? "Check your details.");

      const res = await fetch("/unlock/api/checkout", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ leadToken, address: needsShipping ? address : null, bumpIds: picked, expectedTotal: total }),
      });
      const data = await res.json();
      if (res.status === 409 && data.totalCents !== undefined) {
        // Only shipping moved: show the new total. Otherwise a price did.
        const onlyShipping = data.shipping && quote && data.totalCents - data.shipping.shippingCents === total - quote.shippingCents;
        if (onlyShipping) setQuote(data.shipping);
        throw new Error(`${data.error.message} ${onlyShipping ? "Press Pay again to accept it." : "Reload the page to see it."}`);
      }
      if (!res.ok) throw new Error(data?.error?.message ?? "Payment couldn't start. You haven't been charged.");

      const next = `/unlock/${pub.slug}/offer?o=${encodeURIComponent(data.orderToken)}`;
      const { error: declined, paymentIntent } = await stripe.confirmPayment({
        elements,
        clientSecret: data.clientSecret,
        confirmParams: { return_url: `${window.location.origin}${next}` },
        redirect: "if_required",
      });
      if (declined) throw new Error(declined.message ?? "Your card didn't go through. You haven't been charged.");
      if (paymentIntent && (paymentIntent.status === "succeeded" || paymentIntent.status === "processing")) {
        track("Purchase", { value: total / 100, currency: "USD", content_name: pub.item?.name ?? pub.bumps.find((b) => picked.includes(b.id))?.name }, `purchase-${data.orderToken}`);
        for (const b of pub.bumps.filter((x) => picked.includes(x.id))) {
          track("BumpPurchase", { value: b.price_cents / 100, currency: "USD", content_name: b.name }, `bump-${data.orderToken}-${b.id}`);
        }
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

  const waiting = nothingYet ? "Pick an add-on" : "Enter your address";
  return (
    <form onSubmit={pay} className="space-y-4">
      {pub.bumps.length > 0 && (
        <Card className="space-y-3">
          {pub.bumps.map((b) => (
            <Bump key={b.id} offer={b} checked={picked.includes(b.id)} onChange={(on) => setPicked(on ? [...picked, b.id] : picked.filter((id) => id !== b.id))} />
          ))}
        </Card>
      )}

      {needsShipping && (
        <Card className="space-y-3">
          <h2 className="text-lg font-semibold text-white">Where should we send it?</h2>
          <AddressElement options={{ mode: "shipping", fields: { phone: "always" }, validation: { phone: { required: "never" } } }} onChange={onAddress} />
        </Card>
      )}

      {!nothingYet && (
        <>
          <Card className="space-y-3">
            <h2 className="text-lg font-semibold text-white">Payment</h2>
            <PaymentElement options={{ layout: "tabs" }} />
          </Card>

          <Card>
            <dl className="space-y-2 text-sm">
              {pub.item && (
                <div className="flex justify-between gap-4">
                  <dt className="text-zinc-400">{pub.item.name}</dt>
                  <dd className="text-emerald-300">Free</dd>
                </div>
              )}
              {pub.bumps
                .filter((b) => picked.includes(b.id))
                .map((b) => (
                  <div key={b.id} className="flex justify-between gap-4">
                    <dt className="text-zinc-400">{b.name}</dt>
                    <dd>{formatMoney(b.price_cents)}</dd>
                  </div>
                ))}
              {needsShipping && (
                <div className="flex justify-between gap-4">
                  <dt className="text-zinc-400">
                    Shipping{handling > 0 ? " & handling" : ""}
                    {quote ? ` (${quote.shippingName})` : ""}
                  </dt>
                  <dd>{quote ? formatMoney(quote.shippingCents + handling) : quoting ? "Working it out…" : "Enter your address"}</dd>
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
            {paying ? "Paying…" : total === null ? waiting : `Pay ${formatMoney(total)}`}
          </button>
          <p className="text-center text-xs text-zinc-500">Secure payment by Stripe.{pub.upsell ? " Your card is saved with Stripe so any extra you choose next is one click." : ""}</p>
        </>
      )}
    </form>
  );
}

function Bump({ offer, checked, onChange }: { offer: PublicOffer; checked: boolean; onChange: (on: boolean) => void }) {
  return (
    <Checkbox.Root
      checked={checked}
      onCheckedChange={(v) => onChange(v === true)}
      className="flex w-full items-start gap-3 rounded-xl border-2 border-dashed border-[#d4a83a]/60 bg-[#d4a83a]/5 p-4 text-left data-[state=checked]:border-solid data-[state=checked]:border-[#d4a83a] focus-visible:outline-2 focus-visible:outline-[#d4a83a]"
    >
      <span className="mt-0.5 grid size-5 shrink-0 place-items-center rounded border border-[#d4a83a] bg-zinc-900">
        <Checkbox.Indicator>
          <Check className="size-4 text-[#d4a83a]" aria-hidden />
        </Checkbox.Indicator>
      </span>
      <span className="min-w-0">
        <span className="block font-semibold text-white">
          Yes, add {offer.name} for {formatMoney(offer.price_cents)}
        </span>
        {offer.description && <span className="mt-1 block text-sm text-zinc-400">{offer.description}</span>}
      </span>
    </Checkbox.Root>
  );
}
