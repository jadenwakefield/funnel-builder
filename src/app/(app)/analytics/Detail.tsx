import type { ReactNode } from "react";
import { cookies } from "next/headers";
import Link from "next/link";
import { MIN_VISITORS } from "@/lib/abtest";
import { biggestDrop, safeZone, type TestResult } from "@/lib/analytics/report";
import { sourceName } from "@/lib/analytics/source";
import { conversionRate, formatDuration, formatPercent, type PageNumbers, type Range } from "@/lib/analytics/stats";
import { loadDetail } from "@/lib/analytics/store";
import { myRoot, type FunnelSummary } from "@/lib/funnels";
import { funnelUrl } from "@/lib/site";
import { DayChart, RememberZone } from "./DayChart";
import { ShareLinks } from "./ShareLinks";

// Everything about one funnel: visitors a day, where people stop, where they
// came from, which buttons they press, each page, and links to share.

const num = (n: number) => n.toLocaleString("en-AU");

export async function Detail({ funnel, pages, range }: { funnel: FunnelSummary; pages: PageNumbers[]; range: Range }) {
  const zone = safeZone((await cookies()).get("tz")?.value);
  const [{ days, path, sources, presses, test }, root] = await Promise.all([loadDetail(funnel, range, zone), myRoot()]);
  const drop = biggestDrop(path);
  const most = Math.max(1, ...sources.map((s) => s.visitors));

  return (
    <div className="divide-y border-t">
      <RememberZone current={zone} />
      {days && (
        <Part title="Visitors a day" note={range === "all" ? "The last 90 days." : undefined}>
          <DayChart days={days} />
        </Part>
      )}

      {test && (
        <Part title="Your A/B test" note={`On "${test.page}". Half your fans see each version. Counted since the test began.`}>
          <Test test={test} editUrl={`/edit/${funnel.id}`} />
        </Part>
      )}

      <Part title="How far people get" note="Out of everyone who opened the funnel.">
        {path[0]?.people ? (
          <>
            <ol className="space-y-3">
              {path.map((s) => (
                <li key={s.key} className="grid grid-cols-[1fr_auto] items-baseline gap-x-4 gap-y-1 text-sm sm:grid-cols-[11rem_1fr_7rem] sm:items-center">
                  <span className="font-medium">{s.label}</span>
                  <Bar share={s.share} className="col-span-2 row-start-2 sm:col-span-1 sm:row-start-auto" />
                  <span className="text-right tabular-nums">
                    {num(s.people)} <span className="ml-1.5 text-muted-foreground">{formatPercent(s.share)}</span>
                  </span>
                </li>
              ))}
            </ol>
            {drop && drop.lost >= 0.3 && (
              <p className="mt-4 rounded-md bg-secondary/50 px-3 py-2.5 text-sm leading-relaxed text-foreground/85">
                <strong className="font-semibold text-foreground">
                  The biggest drop is between &ldquo;{drop.from.label}&rdquo; and &ldquo;{drop.to.label}&rdquo;: {formatPercent(drop.lost)} stop there.
                </strong>{" "}
                {drop.tip}
              </p>
            )}
          </>
        ) : (
          <Empty>This fills in as fans visit.</Empty>
        )}
      </Part>

      <Part title="Where they came from" note="Use the links below to name each place yourself.">
        {sources.length ? (
          <table className="w-full text-left text-sm">
            <thead className="text-xs text-muted-foreground">
              <tr>
                <th className="pb-2 font-medium">Place</th>
                <td className="hidden w-2/5 pb-2 sm:table-cell" />
                <th className="pb-2 text-right font-medium">Visitors</th>
                <th className="pb-2 text-right font-medium">Joined</th>
              </tr>
            </thead>
            <tbody className="tabular-nums">
              {sources.map((s) => (
                <tr key={s.source} className="align-top">
                  <th scope="row" className="py-1.5 pr-4 font-medium break-words">
                    {sourceName(s.source)}
                    {s.campaigns.length > 0 && (
                      <ul className="mt-0.5 text-xs font-normal text-muted-foreground">
                        {s.campaigns.slice(0, 5).map((c) => (
                          <li key={c.name}>
                            {c.name}: {num(c.visitors)} {c.visitors === 1 ? "visitor" : "visitors"}, {num(c.joined)} joined
                          </li>
                        ))}
                      </ul>
                    )}
                  </th>
                  <td className="hidden py-1.5 pt-3 sm:table-cell">
                    <Bar share={s.visitors / most} />
                  </td>
                  <td className="py-1.5 text-right">{num(s.visitors)}</td>
                  <td className="py-1.5 pl-3 text-right whitespace-nowrap">
                    {num(s.joined)} <span className="ml-1.5 text-muted-foreground">{formatPercent(conversionRate(s.joined, s.visitors))}</span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <Empty>This fills in as fans visit.</Empty>
        )}
      </Part>

      {presses.length > 0 && (
        <Part title="What they press" note="People who pressed each button or link.">
          <ul className="grid gap-x-10 gap-y-2 text-sm sm:grid-cols-2">
            {presses.slice(0, 12).map((p) => (
              <li key={p.id} className="flex justify-between gap-4">
                <span className="min-w-0 truncate">{p.label}</span>
                <span className="tabular-nums">{num(p.people)}</span>
              </li>
            ))}
          </ul>
        </Part>
      )}

      <Part title="Each page">
        <div className="-mx-6 overflow-x-auto px-6">
          <table className="w-full text-left text-sm whitespace-nowrap">
            <thead className="text-xs text-muted-foreground">
              <tr>
                <th className="pb-2 font-medium">Page</th>
                {["Visitors", "Page views", "Average time", "Sign-ups", "Conversion"].map((h) => (
                  <th key={h} className="pb-2 pl-6 text-right font-medium">
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="tabular-nums">
              {pages.map((p) => (
                <tr key={p.stepId} className={p.name === "Removed page" ? "text-muted-foreground" : ""}>
                  <th scope="row" className="py-1.5 font-medium">
                    {p.name}
                  </th>
                  {[num(p.visitors), num(p.views), formatDuration(p.avgSeconds), num(p.signups), formatPercent(p.conversion)].map((v, i) => (
                    <td key={i} className="py-1.5 pl-6 text-right">
                      {v}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Part>

      {funnel.publishedAt && (
        <Part title="Links to share" id="share" note="One for each place, so you can see which brings the most fans.">
          <ShareLinks link={funnelUrl(root, funnel.slug)} slug={funnel.slug} />
        </Part>
      )}
    </div>
  );
}

function Part({ title, note, id, children }: { title: string; note?: string; id?: string; children: ReactNode }) {
  return (
    <section id={id} className="scroll-mt-4 px-6 py-6">
      <h3 className="text-sm font-semibold">{title}</h3>
      {note && <p className="mt-0.5 text-xs text-muted-foreground">{note}</p>}
      <div className="mt-4">{children}</div>
    </section>
  );
}

function Test({ test, editUrl }: { test: TestResult; editUrl: string }) {
  const { winner, early, rateA, rateB } = test.verdict;
  const most = Math.max(rateA, rateB);
  const did = test.goal === "join" ? "joined" : "pressed a button";
  return (
    <>
      <ul className="space-y-4">
        {(["a", "b"] as const).map((v) => {
          const rate = v === "a" ? rateA : rateB;
          return (
            <li key={v} className="grid grid-cols-[1fr_auto] items-baseline gap-x-4 gap-y-1 text-sm sm:grid-cols-[14rem_1fr_11rem] sm:items-center">
              <span className="min-w-0">
                <span className="font-medium">Version {v.toUpperCase()}</span>
                {winner === v && <span className="ml-2 rounded-full bg-ok/12 px-2 py-0.5 text-xs font-semibold text-ok">Winner</span>}
                {test.words[v] && <span className="block truncate text-xs text-muted-foreground">{test.words[v]}</span>}
              </span>
              <Bar share={most > 0 ? rate / most : 0} className="col-span-2 row-start-2 sm:col-span-1 sm:row-start-auto" />
              <span className="text-right tabular-nums">
                {formatPercent(rate)} <span className="ml-1.5 text-muted-foreground">{num(test[v].wins)} of {num(test[v].visitors)} {did}</span>
              </span>
            </li>
          );
        })}
      </ul>
      <p className="mt-4 rounded-md bg-secondary/50 px-3 py-2.5 text-sm leading-relaxed text-foreground/85">
        {winner ? (
          <>
            <strong className="font-semibold text-foreground">Version {winner.toUpperCase()} is winning.</strong> A gap this big is rarely luck.{" "}
            <Link href={editUrl} className="font-medium text-foreground underline">
              Open the editor
            </Link>{" "}
            and press &ldquo;Keep only {winner.toUpperCase()}&rdquo;.
          </>
        ) : early ? (
          <>Too early to say. Give it at least a week and {MIN_VISITORS} fans for each version. An early lead often disappears.</>
        ) : (
          <>No clear winner yet. Leave it running, or test a bigger change: small ones rarely show a difference.</>
        )}
      </p>
    </>
  );
}

export function Bar({ share, className = "" }: { share: number; className?: string }) {
  return (
    <span aria-hidden className={`block h-2.5 rounded-r bg-foreground/[0.08] ${className}`}>
      <span className="block h-full rounded-r bg-chart-2" style={{ width: `${share * 100}%`, minWidth: share > 0 ? 2 : 0 }} />
    </span>
  );
}

function Empty({ children }: { children: ReactNode }) {
  return <p className="text-sm text-muted-foreground">{children}</p>;
}
