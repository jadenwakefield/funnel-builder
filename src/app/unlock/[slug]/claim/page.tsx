import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { pageBySlug, publicPage } from "@/unlock/config";
import { stepNames } from "@/unlock/flow";
import { leadByToken } from "@/unlock/store";
import { Checkout } from "@/unlock/ui/Checkout";
import { btn, Card, DraftBar, OfferImage, Shell, StartAgain, Title } from "@/unlock/ui/parts";
import { Pixel } from "@/unlock/ui/Pixel";

// Straight after the email. Shows whatever this page offers right now: the
// free download, the checkout, both, or just "you're on the list".
export const metadata: Metadata = { title: "You're in", robots: { index: false } };

type Props = PageProps<"/unlock/[slug]/claim">;

export default function ClaimPage({ params, searchParams }: Props) {
  return (
    <Suspense fallback={<div className="min-h-dvh bg-[#0a0a0a]" />}>
      <Load params={params} searchParams={searchParams} />
    </Suspense>
  );
}

async function Load({ params, searchParams }: Pick<Props, "params" | "searchParams">) {
  const [{ slug }, { l }] = await Promise.all([params, searchParams]);
  const page = await pageBySlug(slug);
  if (!page) notFound();
  const lead = typeof l === "string" ? await leadByToken(l) : null;
  if (!lead || lead.funnel_id !== page.id) return <StartAgain artist={page.artist} slug={page.slug} text="That link has expired. Listen again to get back in." />;

  const pub = publicPage(page);
  const { gift, item } = page.plan;
  const steps = stepNames(page.plan);
  return (
    <>
      <DraftBar live={page.live} />
      <Pixel id={page.pixelId} />
      <Shell step={page.pay ? 3 : 2} steps={steps} artist={page.artist}>
        <div className="space-y-6">
          {gift ? (
            <Card className="space-y-3 border-[#d4a83a]/40 text-center">
              <p className="text-sm font-semibold uppercase tracking-wider text-[#d4a83a]">Unlocked</p>
              <h2 className="text-xl font-semibold text-white">{gift.name}</h2>
              <OfferImage src={gift.image_url} alt={gift.name} />
              {gift.description && <p className="text-sm text-zinc-300">{gift.description}</p>}
              <a href={gift.download_url ?? ""} target="_blank" rel="noopener noreferrer" className={btn}>
                Open your gift
              </a>
              <p className="text-xs text-zinc-500">Save this page&apos;s link so you can come back to it.</p>
            </Card>
          ) : (
            !page.pay && (
              <Card className="space-y-3 border-[#d4a83a]/40 text-center">
                <Title>You&apos;re in</Title>
                <p className="text-zinc-300">Thanks for listening to {page.songTitle}. You&apos;ll hear about new music from {page.artist} first.</p>
              </Card>
            )
          )}

          {page.pay && (
            <>
              <div className="space-y-3 text-center">
                <Title>{gift ? "One more thing…" : "You're in"}</Title>
                {item ? (
                  <>
                    <p className="text-zinc-300">
                      I&apos;ll cover the <span className="text-white">{item.name}</span>. You just cover shipping.
                    </p>
                    <OfferImage src={item.image_url} alt={item.name} />
                    {item.description && <p className="text-sm text-zinc-400">{item.description}</p>}
                  </>
                ) : (
                  <p className="text-zinc-300">Want to take something else home? Totally optional.</p>
                )}
              </div>
              <Checkout pub={pub} pay={page.pay} leadToken={lead.token} />
            </>
          )}
        </div>
      </Shell>
    </>
  );
}
