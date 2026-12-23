import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { Suspense } from "react";
import { pageBySlug, paymentsFor } from "@/unlock/config";
import { formatMoney } from "@/unlock/money";
import { settledOrder } from "@/unlock/settle";
import { leadById, orderByToken } from "@/unlock/store";
import { btn, Card, DraftBar, Notice, OfferImage, Shell, StartAgain, Title } from "@/unlock/ui/parts";
import { OtoOffer } from "@/unlock/ui/OtoOffer";
import { Pixel } from "@/unlock/ui/Pixel";

// After paying: the one-click upsell, if the order has one. Arriving here also
// settles the order (paid, printer), in case Stripe's webhook hasn't yet.
export const metadata: Metadata = { title: "Your order", robots: { index: false } };

type Props = PageProps<"/unlock/[slug]/offer">;

export default function OfferPage({ params, searchParams }: Props) {
  return (
    <Suspense fallback={<div className="min-h-dvh bg-[#0a0a0a]" />}>
      <Load params={params} searchParams={searchParams} />
    </Suspense>
  );
}

async function Load({ params, searchParams }: Pick<Props, "params" | "searchParams">) {
  const [{ slug }, { o }] = await Promise.all([params, searchParams]);
  const page = await pageBySlug(slug);
  if (!page) notFound();
  const found = typeof o === "string" ? await orderByToken(o) : null;
  if (!found || found.funnel_id !== page.id) return <StartAgain artist={page.artist} slug={page.slug} text="We couldn't find that order." />;
  const { order, notCharged } = await settledOrder(found);
  const steps = ["Listen", "Unlock", "Claim", "Bonus", "Done"];

  if (order.status !== "paid" && !notCharged) {
    return (
      <Shell step={3} steps={steps} artist={page.artist}>
        <Card className="space-y-4 text-center">
          <p className="text-zinc-300">We&apos;re still checking your payment. Don&apos;t pay again. Give it a minute, then check here.</p>
          <a href={`/unlock/${page.slug}/offer?o=${order.token}`} className={btn}>
            Check again
          </a>
        </Card>
      </Shell>
    );
  }
  if (order.status !== "paid") {
    const lead = await leadById(order.lead_id);
    return (
      <Shell step={3} steps={steps} artist={page.artist}>
        <Card className="space-y-4 text-center">
          <p className="text-zinc-300">Your payment didn&apos;t go through, so you haven&apos;t been charged.</p>
          <a href={`/unlock/${page.slug}${lead ? `/claim?l=${lead.token}` : ""}`} className={btn}>
            Try again
          </a>
        </Card>
      </Shell>
    );
  }

  const pay = order.upsell ? await paymentsFor(page.artistId) : null;
  const answered = order.oto_status === "accepted" || order.oto_status === "declined" || order.oto_status === "failed";
  if (!order.upsell || answered || !pay || pay.account !== order.stripe_account_id) redirect(`/unlock/${page.slug}/thanks?o=${order.token}`);

  return (
    <>
      <DraftBar live={page.live} />
      <Pixel id={page.pixelId} />
      <Shell step={4} steps={steps} artist={page.artist}>
        <div className="space-y-6">
          <Notice tone="ok">Payment received. Everything you&apos;ve bought is on the last page.</Notice>
          <div className="space-y-3 text-center">
            <p className="text-sm font-semibold uppercase tracking-wider text-[#d4a83a]">One more offer</p>
            <Title>{order.upsell.name}</Title>
            <OfferImage src={order.upsell.image_url} alt={order.upsell.name} />
            {order.upsell.description && <p className="text-zinc-300">{order.upsell.description}</p>}
            <p className="text-2xl font-semibold text-white">{formatMoney(order.upsell.cents)}</p>
          </div>
          <OtoOffer name={order.upsell.name} cents={order.upsell.cents} pay={{ account: pay.account, publishableKey: pay.publishableKey }} orderToken={order.token} />
        </div>
      </Shell>
    </>
  );
}
