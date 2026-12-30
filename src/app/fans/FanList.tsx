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
        <section className="mb-4 rounded-lg border border-zinc-200 bg-white p-4">
          <h2 className="text-sm font-semibold">Where your fans are</h2>
          <p className="mt-0.5 text-xs text-zinc-500">From forms that ask for a city, and fans you add. Press one to see who&apos;s there.</p>
          <div className="mt-3 flex flex-wrap gap-2">
            {cities.slice(0, 12).map((c) => (
              <button
                key={c.key}
                type="button"
                aria-pressed={city === c.key}
                onClick={() => setCity(city === c.key ? "" : c.key)}
                className={`rounded-full px-3 py-1.5 text-sm ${city === c.key ? "bg-zinc-900 text-white" : "bg-zinc-100 hover:bg-zinc-200"}`}
              >
                {c.name} <span className="font-semibold tabular-nums">{c.fans.toLocaleString("en-AU")}</span>
              </button>
            ))}
          </div>
        </section>
      )}

      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-zinc-600" role="status">
          {words || city || music
            ? `${found.length.toLocaleString("en-AU")} found`
            : `${active.toLocaleString("en-AU")} subscribed${fans.length > active ? ` · ${(fans.length - active).toLocaleString("en-AU")} unsubscribed` : ""}`}
        </p>
        {musicians > 0 && (
          <button
            type="button"
            aria-pressed={music}
            onClick={() => setMusic(!music)}
            className={`rounded-full px-3 py-1.5 text-sm sm:ml-auto ${music ? "bg-zinc-900 text-white" : "bg-white hover:bg-zinc-200"}`}
          >
            Makes music <span className="font-semibold tabular-nums">{musicians.toLocaleString("en-AU")}</span>
          </button>
        )}
        <label className="relative w-full sm:w-72">
          <span className="sr-only">Search your fans</span>
          <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-zinc-400" aria-hidden />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search name, email, city"
            className="w-full rounded-lg border border-zinc-300 bg-white py-2 pr-3 pl-9 text-base outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20 sm:text-sm"
          />
        </label>
      </div>

      <div className="overflow-x-auto rounded-lg border border-zinc-200 bg-white">
        <table className="w-full text-left text-sm">
          <thead className="border-b border-zinc-200 bg-zinc-50 text-xs font-semibold text-zinc-600">
            <tr>
              {["Email", "First name", "Mobile", "Country", "City", "Funnel", "Joined"].map((h) => (
                <th key={h} className="px-3 py-2">
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-zinc-100">
            {found.slice(0, rows).map((f) => (
              <tr key={f.id} className={f.unsubscribedAt ? "text-zinc-500" : ""}>
                <td className="px-3 py-2 font-medium">
                  {f.email}
                  {f.makesMusic && <span className="ml-2 rounded-full bg-violet-100 px-2 py-0.5 text-xs font-normal whitespace-nowrap text-violet-900">Makes music</span>}
                  {f.unsubscribedAt && <span className="ml-2 rounded-full bg-zinc-100 px-2 py-0.5 text-xs font-normal text-zinc-600">Unsubscribed</span>}
                  {!f.reachable && !f.unsubscribedAt && <span className="ml-2 rounded-full bg-amber-100 px-2 py-0.5 text-xs font-normal text-amber-900">Address doesn&apos;t work</span>}
                </td>
                <td className="px-3 py-2">{f.name}</td>
                <td className="px-3 py-2 whitespace-nowrap">{f.phone}</td>
                <td className="px-3 py-2">{f.country}</td>
                <td className="px-3 py-2">{f.city}</td>
                <td className="px-3 py-2">{f.funnel}</td>
                <td className="px-3 py-2 whitespace-nowrap">{dateFmt.format(new Date(f.joinedAt))}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {found.length === 0 && <p className="p-4 text-sm text-zinc-600">Nobody matches that.</p>}
      </div>
      {found.length > rows && (
        <button type="button" onClick={() => setRows(rows + PAGE)} className="mt-3 rounded-md border border-zinc-300 bg-white px-4 py-2 text-sm font-semibold hover:bg-zinc-50">
          Show more
        </button>
      )}
    </>
  );
}
