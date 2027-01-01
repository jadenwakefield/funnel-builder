"use client";

import { Search } from "lucide-react";
import { useDeferredValue, useMemo, useState } from "react";
import { cityKey, topCities } from "@/lib/cities";
import type { FanRow } from "@/lib/fans";

// The fans table, with a search and a button for each city fans gave.

const dateFmt = new Intl.DateTimeFormat("en-AU", { day: "numeric", month: "short", year: "numeric", timeZone: "Australia/Sydney" });
const PAGE = 200; // rows drawn at once, so a long list stays quick

export type ListedFan = Omit<FanRow, "consent">;

export function FanList({ fans }: { fans: ListedFan[] }) {
  const [query, setQuery] = useState("");
  const [city, setCity] = useState("");
  const [music, setMusic] = useState(false);
  const [rows, setRows] = useState(PAGE);
  const words = useDeferredValue(query).trim().toLowerCase();
  const cities = useMemo(() => topCities(fans), [fans]);
  const found = useMemo(
    () => fans.filter((f) => (!music || (f.makesMusic && !f.unsubscribedAt)) && (!city || (cityKey(f.city) === city && !f.unsubscribedAt)) && [f.email, f.name, f.phone, f.country, f.city, f.funnel].some((v) => (v ?? "").toLowerCase().includes(words))),
    [fans, city, music, words],
  );
  const active = fans.filter((f) => !f.unsubscribedAt).length;
  const musicians = fans.filter((f) => f.makesMusic && !f.unsubscribedAt).length;

  return (
    <>
      {cities.length > 0 && (
        <section className="space-y-3">
          <h2 className="text-[0.9375rem] font-semibold tracking-tight">Where your fans are</h2>
          <p className="text-[0.8125rem] text-muted-foreground">From forms that ask for a city, and fans you add. Press one to see who&apos;s there.</p>
          <div className="flex flex-wrap gap-2">
            {cities.slice(0, 12).map((c) => (
              <button
                key={c.key}
                type="button"
                aria-pressed={city === c.key}
                onClick={() => setCity(city === c.key ? "" : c.key)}
                className={`rounded-md px-3 py-1.5 text-sm ring-1 transition-colors ${city === c.key ? "bg-foreground text-background ring-foreground" : "bg-card ring-foreground/10 hover:ring-foreground/30"}`}
              >
                {c.name} <span className="font-semibold tabular-nums">{c.fans.toLocaleString("en-AU")}</span>
              </button>
            ))}
          </div>
        </section>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-muted-foreground" role="status">
          {words || city || music
            ? `${found.length.toLocaleString("en-AU")} found`
            : `${active.toLocaleString("en-AU")} subscribed${fans.length > active ? `, ${(fans.length - active).toLocaleString("en-AU")} unsubscribed` : ""}`}
        </p>
        {musicians > 0 && (
          <button
            type="button"
            aria-pressed={music}
            onClick={() => setMusic(!music)}
            className={`rounded-full px-3 py-1.5 text-sm sm:ml-auto ring-1 transition-colors ${music ? "bg-foreground text-background ring-foreground" : "bg-card ring-foreground/[0.08] hover:bg-accent"}`}
          >
            Makes music <span className="font-semibold tabular-nums">{musicians.toLocaleString("en-AU")}</span>
          </button>
        )}
        <label className="relative w-full sm:w-72">
          <span className="sr-only">Search your fans</span>
          <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search name, email, city"
            className="w-full rounded-lg border border-input bg-card py-2 pr-3 pl-9 text-base outline-none focus:border-ring focus:ring-3 focus:ring-ring/30 sm:text-sm"
          />
        </label>
      </div>

      <div className="overflow-x-auto rounded-2xl bg-card ring-1 ring-foreground/[0.08]">
        <table className="w-full text-left text-sm">
          <thead className="border-b text-xs font-medium text-muted-foreground">
            <tr>
              {["Email", "First name", "Mobile", "Country", "City", "Funnel", "Joined"].map((h) => (
                <th key={h} className="px-3 py-3 font-medium whitespace-nowrap first:pl-6 last:pr-6">
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y">
            {found.slice(0, rows).map((f) => (
              <tr key={f.id} className={f.unsubscribedAt ? "text-muted-foreground" : ""}>
                <td className="py-3 pr-3 pl-6 font-medium">
                  {f.email}
                  {f.makesMusic && <span className="ml-2 rounded-full bg-chart-2/15 px-2 py-0.5 text-xs font-normal whitespace-nowrap text-foreground">Makes music</span>}
                  {f.unsubscribedAt && <span className="ml-2 rounded-full bg-secondary px-2 py-0.5 text-xs font-normal text-muted-foreground">Unsubscribed</span>}
                  {!f.reachable && !f.unsubscribedAt && <span className="ml-2 rounded-full bg-warn/12 px-2 py-0.5 text-xs font-normal text-foreground">Address doesn&apos;t work</span>}
                </td>
                <td className="px-3 py-3">{f.name}</td>
                <td className="px-3 py-3 whitespace-nowrap">{f.phone}</td>
                <td className="px-3 py-3">{f.country}</td>
                <td className="px-3 py-3">{f.city}</td>
                <td className="px-3 py-3">{f.funnel}</td>
                <td className="py-3 pr-6 pl-3 whitespace-nowrap text-muted-foreground tabular-nums">{dateFmt.format(new Date(f.joinedAt))}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {found.length === 0 && <p className="p-4 text-sm text-muted-foreground">Nobody matches that.</p>}
      </div>
      {found.length > rows && (
        <button type="button" onClick={() => setRows(rows + PAGE)} className="mt-3 rounded-md border border-input bg-card px-4 py-2 text-sm font-semibold hover:bg-foreground/[0.045]">
          Show more
        </button>
      )}
    </>
  );
}
