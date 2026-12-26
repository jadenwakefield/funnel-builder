"use client";

import { Search } from "lucide-react";
import { useDeferredValue, useMemo, useState } from "react";
import type { FanAnswers } from "@/lib/surveys/store";
import { Decide } from "./Decide";

// Each fan and everything they said. Searching "yes" or "Sydney" finds who said it.

const day = new Intl.DateTimeFormat("en-AU", { day: "numeric", month: "short", year: "numeric", timeZone: "Australia/Sydney" });
const PAGE = 50; // fans drawn at once, so a long list stays quick

// `applying`: these are applications, so each one waits for a yes or no.
export function FanAnswerList({ fans, applying }: { fans: FanAnswers[]; applying: { title: string; artist: string } | null }) {
  const [query, setQuery] = useState("");
  const [rows, setRows] = useState(PAGE);
  const words = useDeferredValue(query).trim().toLowerCase();
  const found = useMemo(() => fans.filter((f) => [f.email, f.name, ...f.answers.flatMap((a) => a.a)].some((v) => (v ?? "").toLowerCase().includes(words))), [fans, words]);
  return (
    <section>
      <div className="mt-6 mb-3 flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-lg font-semibold">{applying ? "Who applied" : "Fan by fan"}</h2>
        <label className="relative w-full sm:w-72">
          <span className="sr-only">Search fans and answers</span>
          <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-zinc-400" aria-hidden />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search a name or an answer"
            className="w-full rounded-lg border border-zinc-300 bg-white py-2 pr-3 pl-9 text-base outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20 sm:text-sm"
          />
        </label>
      </div>
      <p role="status" className={words ? "mb-2 text-sm text-zinc-600" : "sr-only"}>
        {words && `${found.length.toLocaleString("en-AU")} found`}
      </p>
      <ul className="space-y-3">
        {found.slice(0, rows).map((f) => (
          <li key={f.id} className="rounded-lg border border-zinc-200 bg-white p-4">
            <div className="flex flex-wrap items-baseline justify-between gap-x-3">
              <p className="min-w-0 font-semibold break-words">{f.name?.trim() || f.email}</p>
              <p className="text-xs text-zinc-500">{day.format(new Date(f.at))}</p>
            </div>
            {f.name?.trim() && <p className="text-sm break-all text-zinc-600">{f.email}</p>}
            <dl className="mt-3 space-y-2.5 text-sm">
              {f.answers.map((a) => (
                <div key={a.id}>
                  <dt className="break-words text-zinc-600">{a.q}</dt>
                  <dd className="font-medium break-words whitespace-pre-line">{a.a.join(", ")}</dd>
                </div>
              ))}
            </dl>
            {applying && <Decide fan={f} {...applying} />}
          </li>
        ))}
      </ul>
      {found.length > rows && (
        <button type="button" onClick={() => setRows(rows + PAGE)} className="mt-3 rounded-md border border-zinc-300 bg-white px-4 py-2 text-sm font-semibold hover:bg-zinc-50">
          Show more
        </button>
      )}
    </section>
  );
}
