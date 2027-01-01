import { ChartNoAxesColumn, ChevronRight } from "lucide-react";
import { Page, PageHeader } from "@/components/shell/page";
import { EmptyState, LoadingState } from "@/components/shell/states";
import { Button } from "@/components/ui/button";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { loadAnalytics } from "@/lib/analytics/store";
import { RANGES, formatDuration, formatPercent, parseRange, type Range } from "@/lib/analytics/stats";
import { myRoot } from "@/lib/funnels";
import { funnelUrl, withoutHttp } from "@/lib/site";
import { Detail } from "./Detail";

export const metadata: Metadata = { title: "Stats" };

// Visits, time and sign-ups for each live funnel, and one funnel in depth.
// ?range=7d|30d|all (30 days if left out), ?funnel={id} for one funnel.

export default function AnalyticsPage({ searchParams }: PageProps<"/analytics">) {
  return (
    <Page>
      <PageHeader title="Stats" description="Who visited, who joined, and where people stop." />
      <div className="space-y-6">
        <Suspense fallback={<LoadingState label="Loading your stats" />}>
          <Stats searchParams={searchParams} />
        </Suspense>
      </div>
    </Page>
  );
}

async function Stats({ searchParams }: { searchParams: PageProps<"/analytics">["searchParams"] }) {
  const sp = await searchParams;
  const range = parseRange(sp.range);
  const only = typeof sp.funnel === "string" ? sp.funnel : null;
  const [all, root] = await Promise.all([loadAnalytics(range), myRoot()]);
  const shown = only ? all.filter((a) => a.funnel.id === only) : all;
  const detailed = shown.length === 1;
  const href = (r: Range) => `/analytics?range=${r}${only ? `&funnel=${only}` : ""}`;

  return (
    <>
      <div className="flex flex-wrap items-center gap-4">
        <nav aria-label="Date range" className="inline-flex gap-1 rounded-lg bg-card p-1 ring-1 ring-foreground/[0.08]">
          {(Object.keys(RANGES) as Range[]).map((r) => (
            <Link
              key={r}
              href={href(r)}
              aria-current={r === range ? "page" : undefined}
              className="rounded-md px-3 py-1.5 text-[0.8125rem] font-medium text-muted-foreground transition-colors hover:text-foreground aria-[current=page]:bg-foreground/12 aria-[current=page]:text-foreground"
            >
              {RANGES[r]}
            </Link>
          ))}
        </nav>
        {only && all.length > 1 && (
          <Link href={`/analytics?range=${range}`} className="text-[0.8125rem] font-medium text-muted-foreground transition-colors hover:text-foreground">
            Show all funnels
          </Link>
        )}
      </div>

      {shown.length === 0 && <EmptyState icon={ChartNoAxesColumn} title="Nothing to count yet" body="Publish a funnel and share its link. Its visitors and new fans show up here." />}

      {shown.map(({ funnel, numbers }) => (
        <section key={funnel.id} className="overflow-hidden rounded-2xl bg-card ring-1 ring-foreground/[0.08]">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 px-6 pt-5">
            <h2 className="text-[0.9375rem] font-semibold tracking-tight">{funnel.name}</h2>
            {funnel.publishedAt && (
              <a href={funnelUrl(root, funnel.slug)} target="_blank" rel="noopener" className="text-[0.8125rem] text-muted-foreground transition-colors hover:text-foreground">
                {withoutHttp(funnelUrl(root, funnel.slug))}
              </a>
            )}
            <Button asChild variant="outline" size="sm" className="ml-auto">
              <Link href={`/edit/${funnel.id}`}>Edit</Link>
            </Button>
          </div>

          <dl className="grid grid-cols-2 gap-y-5 px-6 pt-5 pb-6 sm:grid-cols-4">
            <Tile label="New fans" value={numbers.signups.toLocaleString("en-AU")} note={numbers.musicians ? `${numbers.musicians.toLocaleString("en-AU")} ${numbers.musicians === 1 ? "makes" : "make"} music too` : "joined on this funnel"} />
            <Tile label="Visitors" value={numbers.visitors.toLocaleString("en-AU")} note={count(numbers.views, "page view")} />
            <Tile label="Joined" value={formatPercent(numbers.conversion)} note="of everyone who visited" />
            <Tile label="Average visit" value={formatDuration(numbers.avgSeconds)} note={count(numbers.visits, "visit")} />
          </dl>

          {detailed ? (
            <Detail funnel={funnel} pages={numbers.pages} range={range} />
          ) : (
            <Link href={`/analytics?range=${range}&funnel=${funnel.id}`} className="group flex items-center gap-2 border-t px-6 py-3.5 text-[0.8125rem] font-medium transition-colors hover:bg-foreground/[0.045]">
              See where fans come from and where they stop
              <ChevronRight className="size-4 text-muted-foreground transition-transform group-hover:translate-x-0.5" aria-hidden />
            </Link>
          )}
        </section>
      ))}

      {shown.length > 0 && (
        <details className="text-[0.8125rem] leading-relaxed text-muted-foreground">
          <summary className="cursor-pointer font-medium">How these are counted</summary>
          <p className="mt-2 max-w-3xl">
            Every funnel is counted on its own, so a fan who joins two of them counts on both. Visitors are people, counted once per phone or computer. Time is how long the page was on screen. Your own previews in the editor
            aren&apos;t counted, and nor are links opened with <span className="whitespace-nowrap">?fresh</span>. Visits are counted from the day this was switched on, so fans who joined
            before then have no visit to match. Where fans come from and what they press started being counted later, so those numbers can be smaller at first.
          </p>
        </details>
      )}
    </>
  );
}

const count = (n: number, one: string) => `${n.toLocaleString("en-AU")} ${one}${n === 1 ? "" : "s"}`;

function Tile({ label, value, note }: { label: string; value: string; note: string }) {
  return (
    <div>
      <dt className="text-xs font-medium text-muted-foreground">{label}</dt>
      <dd className="mt-1 font-title text-3xl leading-none font-semibold tracking-tight tabular-nums">{value}</dd>
      <dd className="mt-1.5 text-xs text-muted-foreground">{note}</dd>
    </div>
  );
}
