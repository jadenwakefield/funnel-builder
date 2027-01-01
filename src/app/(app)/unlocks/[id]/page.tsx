import { Notice, Page, PageHeader } from "@/components/shell/page";
import { LoadingState } from "@/components/shell/states";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { APP_URL } from "@/lib/site";
import { listMyOffers, myName, myPage } from "@/lib/unlocks/store";
import { picksFrom, planFor } from "@/unlock/config";
import { LiveBar } from "./LiveBar";
import { PageForm } from "./PageForm";

export const metadata: Metadata = { title: "Unlock page" };

type Props = PageProps<"/unlocks/[id]">;

export default function UnlockSettingsPage({ params }: Props) {
  return (
    <Page>
      <PageHeader title="Unlock page" back={{ href: "/unlocks", label: "Unlock pages" }} />
      <div className="max-w-2xl space-y-6">
        <Suspense fallback={<LoadingState label="Loading" />}>
          <Load params={params} />
        </Suspense>
      </div>
    </Page>
  );
}

async function Load({ params }: { params: Props["params"] }) {
  const { id } = await params;
  const offers = await listMyOffers();
  const choices = offers.map((o) => ({ id: o.id, kind: o.kind, name: o.name, priceCents: o.price_cents }));
  if (id === "new") return <PageForm page={null} offers={choices} artistName={await myName()} base={APP_URL} />;

  const page = await myPage(id);
  if (!page) notFound();
  const { plan, testMode } = await planFor(page.artist_id, picksFrom(page, offers));
  return (
    <>
      <LiveBar id={page.id} live={page.status === "live"} url={`${APP_URL}/unlock/${page.slug}`} canGoLive={!!page.audio_url} />
      {plan.hidden.length > 0 && (
        <Notice tone="warn">
          <p className="font-semibold">Fans don&apos;t see these yet</p>
          <ul className="mt-1 list-disc space-y-1 pl-5">
            {plan.hidden.map((h, i) => (
              <li key={i}>
                {h.name}: {h.why}
              </li>
            ))}
          </ul>
          <p className="mt-2">The page still works and still collects emails.</p>
        </Notice>
      )}
      {testMode && <Notice tone="warn">Payments are in test mode: only Stripe&apos;s test cards work, and no real money moves.</Notice>}
      <PageForm key={page.id} page={page} offers={choices} artistName="" base={APP_URL} />
    </>
  );
}
