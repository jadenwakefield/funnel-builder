import { Gift, Plus } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { Page, PageHeader, Panel, RowLink } from "@/components/shell/page";
import { EmptyState, LoadingState } from "@/components/shell/states";
import { Button } from "@/components/ui/button";
import { listMyOffers } from "@/lib/unlocks/store";
import { formatMoney } from "@/unlock/money";

export const metadata: Metadata = { title: "Offers" };

// Everything the artist gives away or sells. Unlock pages pick from this list.

const KIND = { digital: "Download", physical: "Physical item", service: "Service" } as const;

export default function OffersPage() {
  return (
    <Page>
      <PageHeader
        title="Offers"
        description="What you give away or sell. Add each one once, then pick it on any unlock page."
        actions={
          <Button asChild className="font-semibold">
            <Link href="/offers/new">
              <Plus aria-hidden /> Add an offer
            </Link>
          </Button>
        }
      />
      <Suspense fallback={<LoadingState label="Loading your offers" />}>
        <List />
      </Suspense>
    </Page>
  );
}

async function List() {
  const offers = await listMyOffers();
  if (!offers.length) return <EmptyState icon={Gift} title="No offers yet" body="Add a free download, some merch or something only you can make. They're optional: an unlock page with none just collects emails." />;
  return (
    <Panel>
      <ul>
        {offers.map((o) => (
          <RowLink key={o.id} href={`/offers/${o.id}`} title={o.name} description={KIND[o.kind]} note={o.price_cents ? formatMoney(o.price_cents) : "No price"} />
        ))}
      </ul>
    </Panel>
  );
}
