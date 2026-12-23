import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { APP_URL } from "@/lib/site";
import { listMyOffers, myName, myPage } from "@/lib/unlocks/store";
import { picksFrom, planFor } from "@/unlock/config";
import { LiveBar } from "./LiveBar";
import { PageForm } from "./PageForm";

export const metadata: Metadata = { title: "Unlock page · Funnel Builder" };

type Props = PageProps<"/unlocks/[id]">;

export default function UnlockSettingsPage({ params }: Props) {
  return (
    <main className="min-h-dvh bg-zinc-100 font-sans text-zinc-900">
      <header className="flex items-center gap-3 border-b border-zinc-200 bg-white px-4 py-3">
        <Link href="/unlocks" className="text-sm text-zinc-600 hover:text-zinc-900">
          ← Unlock pages
        </Link>
        <h1 className="flex-1 text-base font-semibold">Unlock page</h1>
      </header>
      <div className="mx-auto max-w-2xl space-y-4 p-4">
        <Suspense fallback={<p className="text-sm text-zinc-500">Loading…</p>}>
          <Load params={params} />
        </Suspense>
      </div>
    </main>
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
        <div className="rounded-lg border border-amber-300 bg-amber-50 p-4 text-sm text-amber-950">
          <p className="font-semibold">Fans don&apos;t see these yet</p>
          <ul className="mt-1 list-disc space-y-1 pl-5">
            {plan.hidden.map((h, i) => (
              <li key={i}>
                {h.name}: {h.why}
              </li>
            ))}
          </ul>
          <p className="mt-2">The page still works and still collects emails.</p>
        </div>
      )}
      {testMode && <p className="rounded-lg border border-amber-300 bg-amber-50 p-4 text-sm text-amber-950">Payments are in test mode: only Stripe&apos;s test cards work, and no real money moves.</p>}
      <PageForm key={page.id} page={page} offers={choices} artistName="" base={APP_URL} />
    </>
  );
}
