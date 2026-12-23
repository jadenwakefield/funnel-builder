import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { pageBySlug } from "@/unlock/config";
import type { OfferKind } from "@/unlock/flow";
import { formatMoney } from "@/unlock/money";
import { settledOrder } from "@/unlock/settle";
import { orderByToken, type Order } from "@/unlock/store";
import { Card, DraftBar, Shell, StartAgain, Title } from "@/unlock/ui/parts";
import { Pixel } from "@/unlock/ui/Pixel";

// The last page after a purchase: everything they've got. What was bought
// comes from the order itself, so later edits to an offer don't change it.
export const metadata: Metadata = { title: "Thank you", robots: { index: false } };

type Props = PageProps<"/unlock/[slug]/thanks">;

export default function ThanksPage({ params, searchParams }: Props) {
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
  const paid = order.status === "paid";
  const { gift } = page.plan;
  const steps = ["Listen", "Unlock", "Claim", ...(order.upsell ? ["Bonus"] : []), "Done"];

  return (
    <>
      <DraftBar live={page.live} />
      <Pixel id={page.pixelId} />
      <Shell step={steps.length} steps={steps} artist={page.artist}>
        <div className="space-y-5">
          <Title>Thank you</Title>
          {paid ? (
            <p className="text-center text-zinc-300">
              You paid {formatMoney(order.total_cents + (order.oto_status === "accepted" ? (order.oto_cents ?? 0) : 0))}. Save this page&apos;s link so you can come back to it.
            </p>
          ) : (
            <p className="text-center text-zinc-300">
              {notCharged ? "Your payment didn't go through, so nothing has been charged or sent." : "We're still checking your payment. Don't pay again. Give it a minute, then refresh this page."}
            </p>
          )}

          {gift && <Got name={gift.name} kind="digital" url={gift.download_url} note={null} order={order} />}
          {paid && order.items.map((i) => <Got key={i.id} name={i.name} kind={i.kind} url={i.download_url} note={i.service_note} order={order} />)}
          {paid && order.upsell && order.oto_status === "accepted" && <Got name={order.upsell.name} kind={order.upsell.kind} url={order.upsell.download_url} note={order.upsell.service_note} order={order} />}

          <Card className="space-y-2">
            <h2 className="font-semibold text-white">What&apos;s next</h2>
            <p className="text-sm text-zinc-300">Keep an eye on your inbox. You&apos;ll hear about new music before anyone else.</p>
          </Card>
        </div>
      </Shell>
    </>
  );
}

function Got({ name, kind, url, note, order }: { name: string; kind: OfferKind; url: string | null; note: string | null; order: Order }) {
  return (
    <Card className="space-y-2">
      <h2 className="font-semibold text-white">{name}</h2>
      <p className="text-sm text-zinc-300">
        {kind === "digital" && url ? (
          <a href={url} target="_blank" rel="noopener noreferrer" className="font-semibold text-[#d4a83a] underline underline-offset-4">
            Open it here
          </a>
        ) : kind === "service" ? (
          note
        ) : order.fulfilment_status === "created" && order.recipient ? (
          `Being made and sent to ${order.recipient.city}, ${order.recipient.countryCode}.`
        ) : (
          "We've got your order and payment. We'll get it on its way."
        )}
      </p>
    </Card>
  );
}
