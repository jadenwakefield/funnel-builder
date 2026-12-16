import type { Metadata } from "next";
import { Suspense } from "react";
import { getConfig, publicConfig } from "@/unlock/config";
import { leadByToken } from "@/unlock/store";
import { Checkout } from "@/unlock/ui/Checkout";
import { btn, Card, NotReady, Shell, StartAgain, Title } from "@/unlock/ui/parts";
import { Pixel } from "@/unlock/ui/Pixel";

// Step 2 delivered + step 3: the free gift link, then the tripwire checkout.
export const metadata: Metadata = { title: "Your gift", robots: { index: false } };

export default function ClaimPage({ searchParams }: PageProps<"/unlock/claim">) {
  return (
    <Suspense fallback={<div className="min-h-dvh bg-[#0a0a0a]" />}>
      <Load searchParams={searchParams} />
    </Suspense>
  );
}

async function Load({ searchParams }: { searchParams: PageProps<"/unlock/claim">["searchParams"] }) {
  const { l } = await searchParams;
  const cfg = getConfig();
  if (!cfg) return <NotReady />;
  const pub = publicConfig(cfg);
  const lead = typeof l === "string" ? await leadByToken(l) : null;
  if (!lead) return <StartAgain artist={pub.artist} text="That link has expired. Listen again to unlock your gift." />;

  return (
    <>
      <Pixel id={pub.pixelId} />
      <Shell step={3} artist={pub.artist}>
        <div className="space-y-6">
          <Card className="space-y-3 border-[#d4a83a]/40 text-center">
            <p className="text-sm font-semibold uppercase tracking-wider text-[#d4a83a]">Unlocked</p>
            <h2 className="text-xl font-semibold text-white">{cfg.gift.name}</h2>
            <a href={cfg.gift.url} target="_blank" rel="noopener noreferrer" className={btn}>
              Open your gift
            </a>
            <p className="text-xs text-zinc-500">{lead.kit_status === "ok" ? "It's in your inbox too." : "Save this link so you can come back to it."}</p>
          </Card>

          <div className="space-y-3 text-center">
            <Title>One more thing…</Title>
            <p className="text-zinc-300">
              I&apos;ll cover the <span className="text-white">{pub.tripwire.name}</span>. You just cover shipping.
            </p>
            {pub.tripwire.imageUrl && (
              // eslint-disable-next-line @next/next/no-img-element -- the artist's own product photo, any host
              <img src={pub.tripwire.imageUrl} alt={pub.tripwire.name} className="mx-auto aspect-square w-full max-w-xs rounded-2xl object-cover" />
            )}
          </div>

          <Checkout pub={pub} leadToken={lead.token} />
        </div>
      </Shell>
    </>
  );
}
