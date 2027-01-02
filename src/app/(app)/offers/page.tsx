import { ArrowRight, Download, Package, Plus, Sparkles } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { Page, PageHeader } from "@/components/shell/page";
import { LoadingState } from "@/components/shell/states";
import { Tile } from "@/components/shell/tile";
import { Button } from "@/components/ui/button";
import { listMyOffers, offersInUse } from "@/lib/unlocks/store";
import { formatMoney } from "@/unlock/money";

export const metadata: Metadata = { title: "Downloads and offers" };

// Everything the artist gives away or sells. Unlock pages pick from this list.

const KINDS = {
  digital: { label: "Download", icon: Download, title: "A download", body: "An unreleased song, stems, a lyric sheet. Fans get the link once they've joined or paid." },
  physical: { label: "Physical item", icon: Package, title: "Something you post", body: "A shirt, a vinyl, a poster. Give it away or sell it, and the fan pays the postage." },
  service: { label: "Service", icon: Sparkles, title: "Something only you can do", body: "A feedback call, a shout-out, a mix review. You sort out the details with them after." },
} as const;

export default function OffersPage() {
  return (
    <Page>
      <PageHeader
        title="Downloads and offers"
        description="What fans get from your funnels. Add each one once, then pick it on any page."
        actions={
          <Button asChild variant="secondary">
            <Link href="/offers/new">
              <Plus aria-hidden /> Add one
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
  const [offers, used] = await Promise.all([listMyOffers(), offersInUse()]);
  return (
    <div className="space-y-10">
      {offers.length > 0 && (
        <ul className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {offers.map((o) => {
            const { icon: Icon, label } = KINDS[o.kind];
            const on = used.get(o.id) ?? [];
            return (
              <Tile as="li" lift key={o.id} className="group p-0">
                <div className="relative grid aspect-[4/3.6] place-items-center overflow-hidden bg-foreground/[0.04]">
                  {o.image_url ? (
                    // eslint-disable-next-line @next/next/no-img-element -- the artist's own picture, any host
                    <img src={o.image_url} alt="" loading="lazy" referrerPolicy="no-referrer" className="absolute inset-0 size-full object-cover transition-transform duration-500 ease-out group-hover:scale-[1.03]" />
                  ) : (
                    <Icon className="size-9 text-muted-foreground opacity-60" strokeWidth={1.25} aria-hidden />
                  )}
                </div>
                <div className="flex flex-1 flex-col gap-1 p-5">
                  <div className="flex items-start justify-between gap-4">
                    <h3 className="line-clamp-2 leading-snug font-medium">
                      <Link href={`/offers/${o.id}`} className="after:absolute after:inset-0 after:rounded-3xl">
                        {o.name}
                      </Link>
                    </h3>
                    <p className="shrink-0 font-medium tabular-nums">{o.price_cents ? formatMoney(o.price_cents) : "Free"}</p>
                  </div>
                  <p className="text-[0.8125rem] text-muted-foreground">{label}</p>
                  <p className="mt-auto pt-3 text-[0.8125rem] text-muted-foreground">{on.length === 0 ? "Not on a page yet" : on.length === 1 ? `On ${on[0]}` : `On ${on.length} pages`}</p>
                </div>
              </Tile>
            );
          })}
        </ul>
      )}
      <section aria-labelledby="ideas" className="space-y-5">
        <h2 id="ideas" className={offers.length ? "font-title text-lg font-semibold tracking-tight" : "font-title text-2xl leading-tight font-semibold tracking-tight"}>
          {offers.length ? "Add another" : "What could a fan get from you?"}
        </h2>
        <ul className="grid gap-5 md:grid-cols-3">
          {Object.entries(KINDS).map(([kind, { icon: Icon, title, body }]) => (
            <Tile as="li" lift key={kind} className="min-h-56 justify-between gap-6">
              <span className="grid size-12 place-items-center rounded-2xl bg-foreground/[0.06] ring-1 ring-foreground/10">
                <Icon className="size-5" strokeWidth={1.5} aria-hidden />
              </span>
              <div>
                <h3 className="font-title text-xl leading-tight font-semibold tracking-tight">
                  <Link href={`/offers/new?kind=${kind}`} className="after:absolute after:inset-0 after:rounded-3xl">
                    {title}
                  </Link>
                </h3>
                <p className="mt-1.5 text-sm leading-5 text-pretty text-muted-foreground">{body}</p>
              </div>
              <ArrowRight className="size-4 text-muted-foreground" aria-hidden />
            </Tile>
          ))}
        </ul>
      </section>
    </div>
  );
}
