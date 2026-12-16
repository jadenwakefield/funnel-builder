import type { Metadata } from "next";
import { Suspense } from "react";
import { getConfig, publicConfig } from "@/unlock/config";
import { errorText, log } from "@/unlock/log";
import { formatMoney } from "@/unlock/money";
import { settleTripwire } from "@/unlock/settle";
import { orderByToken, type Order } from "@/unlock/store";
import { Card, NotReady, Shell, StartAgain, Title } from "@/unlock/ui/parts";
import { Pixel } from "@/unlock/ui/Pixel";

// Step 5: what they got, digital and physical, and what's next.
export const metadata: Metadata = { title: "Thank you", robots: { index: false } };

export default function ThanksPage({ searchParams }: PageProps<"/unlock/thanks">) {
  return (
    <Suspense fallback={<div className="min-h-dvh bg-[#0a0a0a]" />}>
      <Load searchParams={searchParams} />
    </Suspense>
  );
}

const link = "font-semibold text-[#d4a83a] underline underline-offset-4";

async function Load({ searchParams }: { searchParams: PageProps<"/unlock/thanks">["searchParams"] }) {
  const { o } = await searchParams;
  const cfg = getConfig();
  if (!cfg) return <NotReady />;
  const pub = publicConfig(cfg);
  const found = typeof o === "string" ? await orderByToken(o) : null;
  if (!found) return <StartAgain artist={pub.artist} text="We couldn't find that order." />;
  let order: Order = found;
  if (order.payment_intent_id && (order.status !== "paid" || order.fulfilment_status !== "created")) {
    try {
      order = (await settleTripwire(cfg, order.payment_intent_id)).order;
    } catch (e) {
      log("settle_on_page_failed", { order: order.id, error: errorText(e) }, "error");
    }
  }
  const paid = order.status === "paid";

  return (
    <>
      <Pixel id={pub.pixelId} />
      <Shell step={5} artist={pub.artist}>
        <div className="space-y-5">
          <Title>Thank you</Title>
          <p className="text-center text-zinc-300">Here&apos;s everything you&apos;ve got. A receipt is on its way to {order.email}.</p>

          <Card className="space-y-2">
            <h2 className="font-semibold text-white">Your free gift</h2>
            <p className="text-sm text-zinc-300">
              {cfg.gift.name}:{" "}
              <a href={cfg.gift.url} target="_blank" rel="noopener noreferrer" className={link}>
                open it
              </a>
            </p>
          </Card>

          <Card className="space-y-2">
            <h2 className="font-semibold text-white">{pub.tripwire.name}</h2>
            <p className="text-sm text-zinc-300">
              {!paid
                ? "Your payment hasn't come through, so nothing has been charged or sent."
                : order.fulfilment_status === "created"
                  ? `Being made and sent to ${order.recipient.city}, ${order.recipient.countryCode}. You'll get an email with tracking when it ships.`
                  : "We've got your order and payment. We'll email you when it ships."}
            </p>
            {paid && <p className="text-xs text-zinc-500">Paid {formatMoney(order.total_cents)} (shipping & handling{order.bump ? ` + ${pub.bump.name}` : ""}).</p>}
          </Card>

          {paid && order.bump && (
            <Card className="space-y-2">
              <h2 className="font-semibold text-white">{cfg.bump.name}</h2>
              <p className="text-sm text-zinc-300">
                <a href={cfg.bump.url} target="_blank" rel="noopener noreferrer" className={link}>
                  Open it here
                </a>
              </p>
            </Card>
          )}

          {order.oto_status === "accepted" && (
            <Card className="space-y-2">
              <h2 className="font-semibold text-white">{pub.oto.name}</h2>
              <p className="text-sm text-zinc-300">{pub.oto.deliveryNote}</p>
            </Card>
          )}

          <Card className="space-y-2">
            <h2 className="font-semibold text-white">What&apos;s next</h2>
            <p className="text-sm text-zinc-300">Keep an eye on your inbox. You&apos;ll hear about new music before anyone else.</p>
          </Card>
        </div>
      </Shell>
    </>
  );
}
