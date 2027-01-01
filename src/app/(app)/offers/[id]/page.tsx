import { Page, PageHeader } from "@/components/shell/page";
import { LoadingState } from "@/components/shell/states";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { myOffer } from "@/lib/unlocks/store";
import { OfferForm } from "./OfferForm";

export const metadata: Metadata = { title: "Offer" };

type Props = PageProps<"/offers/[id]">;

export default function OfferPage({ params }: Props) {
  return (
    <Page>
      <PageHeader title="Offer" back={{ href: "/offers", label: "Offers" }} />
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
  if (id === "new") return <OfferForm offer={null} />;
  const offer = await myOffer(id);
  if (!offer) notFound();
  return <OfferForm key={offer.id} offer={offer} />;
}
