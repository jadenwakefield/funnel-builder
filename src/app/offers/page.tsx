import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { listMyOffers } from "@/lib/unlocks/store";
import { formatMoney } from "@/unlock/money";

export const metadata: Metadata = { title: "Offers · Funnel Builder" };

// Everything the artist gives away or sells. Unlock pages pick from this list.

const KIND = { digital: "Download", physical: "Physical item", service: "Service" } as const;

export default function OffersPage() {
  return (
    <main className="min-h-dvh bg-zinc-100 font-sans text-zinc-900">
      <header className="flex items-center gap-3 border-b border-zinc-200 bg-white px-4 py-3">
        <Link href="/" className="text-sm text-zinc-600 hover:text-zinc-900">
          ← Funnels
        </Link>
        <h1 className="flex-1 text-base font-semibold">Offers</h1>
        <Link href="/offers/new" className="rounded-md bg-zinc-900 px-3 py-1.5 text-sm font-semibold text-white hover:bg-zinc-700">
          Add an offer
        </Link>
      </header>
      <div className="mx-auto max-w-2xl space-y-4 p-4">
        <p className="text-sm text-zinc-600">
          What you give away or sell. Add each one once, then pick it on any{" "}
          <Link href="/unlocks" className="text-blue-700 hover:underline">
            unlock page
          </Link>
          . Offers are optional: a page with none just collects emails.
        </p>
        <Suspense fallback={<p className="text-sm text-zinc-500">Loading your offers…</p>}>
          <List />
        </Suspense>
      </div>
    </main>
  );
}

async function List() {
  const offers = await listMyOffers();
  if (!offers.length) return <p className="rounded-lg border border-dashed border-zinc-300 p-6 text-center text-sm text-zinc-600">No offers yet. Add one when you have something ready.</p>;
  return (
    <ul className="divide-y divide-zinc-100 rounded-lg border border-zinc-200 bg-white">
      {offers.map((o) => (
        <li key={o.id}>
          <Link href={`/offers/${o.id}`} className="flex items-center gap-3 px-4 py-3 hover:bg-zinc-50">
            <span className="min-w-0 flex-1 truncate font-medium">{o.name}</span>
            <span className="text-sm text-zinc-600">{o.price_cents ? formatMoney(o.price_cents) : "No price"}</span>
            <span className="rounded-full bg-zinc-100 px-2 py-0.5 text-xs text-zinc-700">{KIND[o.kind]}</span>
          </Link>
        </li>
      ))}
    </ul>
  );
}
