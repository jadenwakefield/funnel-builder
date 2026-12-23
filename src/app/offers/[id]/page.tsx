import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { myOffer } from "@/lib/unlocks/store";
import { OfferForm } from "./OfferForm";

export const metadata: Metadata = { title: "Offer · Funnel Builder" };

type Props = PageProps<"/offers/[id]">;

export default function OfferPage({ params }: Props) {
  return (
    <main className="min-h-dvh bg-zinc-100 font-sans text-zinc-900">
      <header className="flex items-center gap-3 border-b border-zinc-200 bg-white px-4 py-3">
        <Link href="/offers" className="text-sm text-zinc-600 hover:text-zinc-900">
          ← Offers
        </Link>
        <h1 className="flex-1 text-base font-semibold">Offer</h1>
      </header>
      <div className="mx-auto max-w-2xl p-4">
        <Suspense fallback={<p className="text-sm text-zinc-500">Loading…</p>}>
          <Load params={params} />
        </Suspense>
      </div>
    </main>
  );
}

async function Load({ params }: { params: Props["params"] }) {
  const { id } = await params;
  if (id === "new") return <OfferForm offer={null} />;
  const offer = await myOffer(id);
  if (!offer) notFound();
  return <OfferForm key={offer.id} offer={offer} />;
}
