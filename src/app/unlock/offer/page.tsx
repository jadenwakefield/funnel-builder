import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { getConfig, publicConfig } from "@/unlock/config";
import { errorText, log } from "@/unlock/log";
import { formatMoney } from "@/unlock/money";
import { settleTripwire } from "@/unlock/settle";
import { leadById, orderByToken } from "@/unlock/store";
import { btn, Card, Notice, NotReady, Shell, StartAgain, Title } from "@/unlock/ui/parts";
import { OtoOffer } from "@/unlock/ui/OtoOffer";
import { Pixel } from "@/unlock/ui/Pixel";

// Step 4: the one-click upsell. Arriving here also settles the tripwire
// (paid → printer order → Kit tags), in case Stripe's webhook hasn't yet.
export const metadata: Metadata = { title: "Your order", robots: { index: false } };

export default function OfferPage({ searchParams }: PageProps<"/unlock/offer">) {
  return (
    <Suspense fallback={<div className="min-h-dvh bg-[#0a0a0a]" />}>
      <Load searchParams={searchParams} />
    </Suspense>
  );
}

async function Load({ searchParams }: { searchParams: PageProps<"/unlock/offer">["searchParams"] }) {
  const { o } = await searchParams;
  const cfg = getConfig();
  if (!cfg) return <NotReady />;
  const pub = publicConfig(cfg);
  let order = typeof o === "string" ? await orderByToken(o) : null;
  if (!order) return <StartAgain artist={pub.artist} text="We couldn't find that order." />;

  let fulfilmentOk = order.fulfilment_status === "created";
  if (order.payment_intent_id && (order.status !== "paid" || !fulfilmentOk)) {
    try {
      const s = await settleTripwire(cfg, order.payment_intent_id);
      order = s.order;
      fulfilmentOk = s.fulfilmentOk;
    } catch (e) {
      log("settle_on_page_failed", { order: order.id, error: errorText(e) }, "error");
    }
  }

  if (order.status !== "paid") {
    const lead = await leadById(order.lead_id);
    return (
      <Shell step={3} artist={pub.artist}>
        <Card className="space-y-4 text-center">
          <p className="text-zinc-300">Your payment didn&apos;t go through, so you haven&apos;t been charged.</p>
          <a href={lead ? `/unlock/claim?l=${lead.token}` : "/unlock"} className={btn}>
            Try again
          </a>
        </Card>
      </Shell>
    );
  }
  if (order.oto_status === "accepted" || order.oto_status === "declined" || order.oto_status === "failed") redirect(`/unlock/thanks?o=${order.token}`);

  return (
    <>
      <Pixel id={pub.pixelId} />
      <Shell step={4} artist={pub.artist}>
        <div className="space-y-6">
          <Notice tone="ok">
            {fulfilmentOk ? `Payment received. Your ${pub.tripwire.name} is being made.` : `Payment received. We've got your order for the ${pub.tripwire.name} and will email you when it ships.`}
          </Notice>
          <div className="space-y-3 text-center">
            <p className="text-sm font-semibold uppercase tracking-wider text-[#d4a83a]">Wait, one-time offer</p>
            <Title>{pub.oto.name}</Title>
            {pub.oto.description && <p className="text-zinc-300">{pub.oto.description}</p>}
            <p className="text-2xl font-semibold text-white">{formatMoney(pub.oto.priceCents)}</p>
            <p className="text-xs text-zinc-500">Only on this page.</p>
          </div>
          <OtoOffer pub={pub} orderToken={order.token} />
        </div>
      </Shell>
    </>
  );
}
