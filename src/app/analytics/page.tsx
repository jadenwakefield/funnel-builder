import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { loadAnalytics } from "@/lib/analytics/store";
import { RANGES, formatDuration, formatPercent, parseRange, type Range } from "@/lib/analytics/stats";
import { myRoot } from "@/lib/funnels";
import { funnelUrl, withoutHttp } from "@/lib/site";
import { Detail } from "./Detail";

export const metadata: Metadata = { title: "Stats · Funnel Builder" };

// Visits, time and sign-ups for each live funnel, and one funnel in depth.
// ?range=7d|30d|all (30 days if left out), ?funnel={id} for one funnel.

export default function AnalyticsPage({ searchParams }: PageProps<"/analytics">) {
  return (
    <main className="min-h-dvh bg-zinc-100 font-sans text-zinc-900">
      <header className="flex items-center gap-3 border-b border-zinc-200 bg-white px-4 py-3">
        <Link href="/" className="text-sm text-zinc-600 hover:text-zinc-900">
          ← Funnels
        </Link>
        <h1 className="flex-1 text-base font-semibold">Stats</h1>
      </header>
      <div className="mx-auto max-w-5xl space-y-4 p-4">
        <Suspense fallback={<p className="text-sm text-zinc-500">Loading your stats…</p>}>
          <Stats searchParams={searchParams} />
        </Suspense>
      </div>
    </main>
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
      <div className="flex flex-wrap items-center gap-2">
        <nav aria-label="Date range" className="inline-flex rounded-lg border border-zinc-200 bg-white p-0.5">
          {(Object.keys(RANGES) as Range[]).map((r) => (
            <Link
              key={r}
              href={href(r)}
              aria-current={r === range ? "page" : undefined}
              className={`rounded-md px-3 py-1.5 text-sm ${r === range ? "bg-zinc-900 font-semibold text-white" : "text-zinc-700 hover:bg-zinc-100"}`}
            >
              {RANGES[r]}
            </Link>
          ))}
        </nav>
        {only && (
          <Link href={`/analytics?range=${range}`} className="text-sm text-blue-700 hover:underline">
            Show all funnels
          </Link>
        )}
      </div>

      {shown.length === 0 && <p className="text-sm text-zinc-600">No live funnels yet. Publish one and its visits show up here.</p>}

      {shown.map(({ funnel, numbers }) => (
        <section key={funnel.id} className="overflow-hidden rounded-lg border border-zinc-200 bg-white">
          <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1 border-b border-zinc-100 px-4 py-3">
            <h2 className="font-semibold">{funnel.name}</h2>
            {funnel.publishedAt && (
              <a href={funnelUrl(root, funnel.slug)} target="_blank" rel="noopener" className="text-sm text-blue-700 hover:underline">
                {withoutHttp(funnelUrl(root, funnel.slug))}
              </a>
            )}
            <Link href={`/edit/${funnel.id}`} className="ml-auto text-sm text-zinc-600 hover:text-zinc-900">
              Edit
            </Link>
          </div>

          <dl className="grid grid-cols-2 gap-px bg-zinc-100 sm:grid-cols-4">
            <Tile label="Visitors" value={numbers.visitors.toLocaleString("en-AU")} note={`${numbers.views.toLocaleString("en-AU")} page views`} />
            <Tile label="Average visit" value={formatDuration(numbers.avgSeconds)} note={`${numbers.visits.toLocaleString("en-AU")} visits`} />
            <Tile label="Sign-ups" value={numbers.signups.toLocaleString("en-AU")} note={numbers.musicians ? `${numbers.musicians.toLocaleString("en-AU")} ${numbers.musicians === 1 ? "makes" : "make"} music too` : "joined on this funnel"} />
            <Tile label="Conversion" value={formatPercent(numbers.conversion)} note="visitors who signed up" />
          </dl>

          {detailed ? (
            <Detail funnel={funnel} pages={numbers.pages} range={range} />
          ) : (
            <Link href={`/analytics?range=${range}&funnel=${funnel.id}`} className="block border-t border-zinc-100 px-4 py-3 text-sm font-medium text-blue-700 hover:bg-zinc-50">
              See where fans come from and where they stop →
            </Link>
          )}
        </section>
      ))}

      {shown.length > 0 && (
        <p className="text-xs leading-relaxed text-zinc-500">
          Every funnel is counted on its own. A fan who joins two of them counts as a sign-up on both. Visitors are people, counted once per phone or computer. Time is how long the page was on screen. Your own previews in the editor
          aren&apos;t counted, and nor are links opened with <span className="whitespace-nowrap">?fresh</span>. Visits are counted from the day this was switched on, so fans who joined
          before then have no visit to match. Where fans come from and what they press started being counted later, so those numbers can be smaller at first.
        </p>
      )}
    </>
  );
}

function Tile({ label, value, note }: { label: string; value: string; note: string }) {
  return (
    <div className="bg-white px-4 py-3">
      <dt className="text-xs font-medium text-zinc-500">{label}</dt>
      <dd className="mt-0.5 text-2xl font-semibold tabular-nums">{value}</dd>
      <dd className="text-xs text-zinc-500">{note}</dd>
    </div>
  );
}
