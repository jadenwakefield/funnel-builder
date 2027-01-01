"use client";

import { useMemo, useState } from "react";
import { cityById, countryName } from "@/lib/room/cities";
import { LAND } from "@/lib/room/land";
import { dotAt, HEIGHT, spotAt, unpack, WIDTH } from "@/lib/room/projection";
import { count } from "@/lib/room/room";

// The world in dots, with a light on every town that has a fan in it. Only towns
// and how many: never who.

// One path for all the land: thousands of separate dots would slow a phone down.
const land = LAND.flatMap((r, row) => [...unpack(r)].flatMap((c, col) => (c === "1" ? [dotAt(col, row)] : [])))
  .map((d) => `M${d.x.toFixed(2)} ${d.y.toFixed(2)}h0`)
  .join("");

export type Lights = Record<string, number>;
const size = (n: number) => Math.round(Math.min(0.62 + Math.sqrt(n) * 0.2, 2) * 1000) / 1000;

export function WorldMap({ towns, hereIn = [], list, mine, className = "" }: { towns: Lights; hereIn?: string[]; list?: Lights; mine?: string | null; className?: string }) {
  const [over, setOver] = useState<string | null>(null);
  const places = useMemo(
    () =>
      [...new Set([...Object.keys(list ?? {}), ...Object.keys(towns), ...(mine ? [mine] : [])])]
        .flatMap((id) => {
          const city = cityById(id);
          return city ? [{ id, city, ...spotAt(city.lat, city.lon), fans: towns[id] ?? 0, listed: list?.[id] ?? 0 }] : [];
        })
        .sort((a, b) => b.fans + b.listed - a.fans - a.listed), // small lights on top, so they can be pointed at
    [towns, list, mine],
  );
  const shown = places.find((p) => p.id === over);
  const lit = places.filter((p) => p.fans > 0);
  return (
    <div className={`relative ${className}`}>
      <svg viewBox={`0 0 ${WIDTH} ${HEIGHT}`} className="block h-full w-full overflow-visible" role="img" aria-label={lit.length ? `World map with ${count(lit.reduce((n, p) => n + p.fans, 0), "fan")} in ${count(lit.length, "town")}` : "World map"}>
        <path d={land} fill="none" stroke="var(--r-dot)" strokeWidth={0.5} strokeLinecap="round" />
        {places.map((p) => {
          const here = hereIn.includes(p.id);
          const r = size(p.fans || p.listed);
          const on = p.fans > 0 || p.id === mine;
          return (
            <g key={p.id} onPointerEnter={() => setOver(p.id)} onPointerLeave={() => setOver(null)} data-town={p.id}>
              {on && <circle cx={p.x} cy={p.y} r={(r * 2.6).toFixed(2)} fill="var(--r-light)" opacity={0.16} />}
              {(here || p.id === mine) && <circle cx={p.x} cy={p.y} r={r} fill="none" stroke="var(--r-light)" strokeWidth={0.22} className="room-pulse" style={{ transformOrigin: `${p.x}px ${p.y}px` }} />}
              <circle cx={p.x} cy={p.y} r={r} fill={on ? "var(--r-light)" : "none"} stroke={on ? "none" : "var(--r-light)"} strokeWidth={0.25} opacity={on ? 1 : 0.75} />
              <circle cx={p.x} cy={p.y} r={Math.max(r, 1.8)} fill="transparent" />
            </g>
          );
        })}
      </svg>
      {shown && (
        <p className="pointer-events-none absolute z-10 -translate-x-1/2 -translate-y-full rounded-full border border-(--r-line) bg-(--r-card) px-3 py-1 text-xs whitespace-nowrap text-(--r-text) shadow-lg" style={{ left: `${Math.min(Math.max((shown.x / WIDTH) * 100, 8), 92)}%`, top: `calc(${(shown.y / HEIGHT) * 100}% - 0.75rem)` }}>
          {shown.city.name}
          {shown.fans + shown.listed > 0 && <span className="text-(--r-muted)"> · {shown.listed ? `${shown.listed} on your list${shown.fans ? `, ${shown.fans} in the room` : ""}` : count(shown.fans, "fan")}</span>}
        </p>
      )}
    </div>
  );
}

// The same thing in words, most fans first.
export function TownList({ towns, hereIn = [], className = "" }: { towns: Lights; hereIn?: string[]; className?: string }) {
  const rows = Object.entries(towns)
    .flatMap(([id, n]) => {
      const city = cityById(id);
      return city ? [{ id, city, n }] : [];
    })
    .sort((a, b) => b.n - a.n || a.city.name.localeCompare(b.city.name));
  if (!rows.length) return null;
  return (
    <ul className={`grid gap-x-8 @xl:grid-cols-2 @4xl:grid-cols-3 ${className}`}>
      {rows.slice(0, 60).map((r) => (
        <li key={r.id} className="flex items-baseline gap-2 border-b border-(--r-line) py-2.5 text-sm">
          <span aria-hidden className="size-1.5 shrink-0 self-center rounded-full bg-(--r-light)" />
          <span className="min-w-0 truncate">
            {r.city.name} <span className="text-(--r-muted)">{countryName(r.city.country)}</span>
          </span>
          <span className="ml-auto text-(--r-muted) tabular-nums">
            {hereIn.includes(r.id) && <span className="mr-2 text-(--r-text)">here now</span>}
            {r.n}
          </span>
        </li>
      ))}
    </ul>
  );
}
