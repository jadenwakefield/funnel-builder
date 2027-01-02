"use client";

import { useMemo, useState } from "react";
import { cityById, countryName } from "@/lib/room/cities";
import { glow, landsOf, SHAPES } from "@/lib/room/lands";
import { dotAt, HEIGHT, spotAt, WIDTH } from "@/lib/room/projection";
import { count } from "@/lib/room/room";

// The world in dots. A country with fans in it is lit, and the more fans the
// brighter. Most fans only ever say their country, so that's what the map is made
// of; a town someone has told us is a small light on top. Only places and how
// many: never who.

export type Lights = Record<string, number>;
const size = (n: number) => Math.round(Math.min(0.5 + Math.sqrt(n) * 0.14, 1.5) * 1000) / 1000;
const NAMED = Object.keys(SHAPES).length;

export function WorldMap({ towns, lands, hereIn = [], list, mine, className = "" }: { towns: Lights; lands?: Lights; hereIn?: string[]; list?: Lights; mine?: string | null; className?: string }) {
  const [over, setOver] = useState<{ town?: string; land?: string } | null>(null);
  const lit = useMemo(() => lands ?? landsOf(towns), [lands, towns]);
  const most = Math.max(0, ...Object.values(lit));
  const base = useMemo(() => Object.entries(SHAPES).flatMap(([code, d]) => (lit[code] ? [] : [d])).join(""), [lit]);
  const bright = Object.entries(lit).filter(([code, n]) => n > 0 && SHAPES[code]);
  const places = useMemo(
    () =>
      [...new Set([...Object.keys(list ?? {}), ...Object.keys(towns), ...(mine ? [mine] : [])])]
        .flatMap((id) => {
          const city = cityById(id);
          return city ? [{ id, city, ...spotAt(city.lat, city.lon), fans: Math.max(towns[id] ?? 0, list?.[id] ?? 0) }] : [];
        })
        .sort((a, b) => b.fans - a.fans), // small lights on top, so they can be pointed at
    [towns, list, mine],
  );
  const town = places.find((p) => p.id === over?.town);
  const land = over?.land && lit[over.land] ? { code: over.land, at: middle(over.land) } : null;
  const tip = town ? { x: town.x, y: town.y, name: town.city.name, fans: town.fans } : land ? { ...land.at, name: countryName(land.code), fans: lit[land.code] } : null;
  const everyone = bright.reduce((n, [, fans]) => n + fans, 0);
  return (
    <div className={`relative ${className}`} data-lands={NAMED}>
      <svg viewBox={`0 0 ${WIDTH} ${HEIGHT}`} className="block h-full w-full overflow-visible" role="img" aria-label={bright.length ? `World map with ${count(everyone, "fan")} in ${bright.length === 1 ? countryName(bright[0][0]) : `${bright.length} countries`}` : "World map"}>
        <path d={base} fill="none" stroke="var(--r-dot)" strokeWidth={0.5} strokeLinecap="round" />
        {bright.map(([code, n]) => {
          const on = glow(n, most);
          return (
            <g key={code} data-land={code} data-fans={n} onPointerEnter={() => setOver({ land: code })} onPointerLeave={() => setOver(null)} fill="none" stroke="var(--r-light)" strokeLinecap="round">
              <path d={SHAPES[code]} strokeWidth={1.9} opacity={0.14 * on} />
              <path d={SHAPES[code]} strokeWidth={0.64} opacity={over?.land === code ? 1 : on} className="transition-opacity" />
              <path d={SHAPES[code]} strokeWidth={1.3} stroke="transparent" pointerEvents="stroke" />
            </g>
          );
        })}
        {places.map((p) => {
          const here = hereIn.includes(p.id);
          const r = size(p.fans);
          return (
            <g key={p.id} onPointerEnter={() => setOver({ town: p.id })} onPointerLeave={() => setOver(null)} data-town={p.id}>
              {(here || p.id === mine) && <circle cx={p.x} cy={p.y} r={r} fill="none" stroke="var(--r-light)" strokeWidth={0.22} className="room-pulse" style={{ transformOrigin: `${p.x}px ${p.y}px` }} />}
              <circle cx={p.x} cy={p.y} r={r + 0.28} fill="var(--r-deep)" opacity={0.75} />
              <circle cx={p.x} cy={p.y} r={r} fill="var(--r-light)" />
              <circle cx={p.x} cy={p.y} r={Math.max(r, 1.1)} fill="transparent" />
            </g>
          );
        })}
      </svg>
      {tip && (
        <p className="pointer-events-none absolute z-10 -translate-x-1/2 -translate-y-full rounded-full border border-(--r-line) bg-(--r-card) px-3 py-1 text-xs whitespace-nowrap text-(--r-text) shadow-lg" style={{ left: `${Math.min(Math.max((tip.x / WIDTH) * 100, 8), 92)}%`, top: `calc(${(tip.y / HEIGHT) * 100}% - 0.75rem)` }}>
          {tip.name}
          {tip.fans > 0 && <span className="text-(--r-muted)"> · {count(tip.fans, "fan")}</span>}
        </p>
      )}
    </div>
  );
}

// The middle of a country's dots, to hang its name over.
function middle(code: string) {
  const dots = [...SHAPES[code].matchAll(/M([\d.]+) ([\d.]+)/g)].map((m) => ({ x: Number(m[1]), y: Number(m[2]) })).sort((a, b) => a.x - b.x);
  return { x: dots[Math.floor(dots.length / 2)]?.x ?? dotAt(0, 0).x, y: dots.reduce((n, d) => n + d.y, 0) / Math.max(dots.length, 1) };
}

// The same thing in words: every country, most fans first, with the towns we know under it.
export function LandList({ towns, lands, hereIn = [], unknown = 0, className = "" }: { towns: Lights; lands?: Lights; hereIn?: string[]; unknown?: number; className?: string }) {
  const lit = lands ?? landsOf(towns);
  const rows = Object.entries(lit).filter(([, n]) => n > 0).map(([code, n]) => ({ code, n, name: countryName(code) })).sort((a, b) => b.n - a.n || a.name.localeCompare(b.name));
  if (!rows.length) return null;
  const known = Object.entries(towns).flatMap(([id, n]) => { const city = cityById(id); return city ? [{ id, n, city }] : []; }).sort((a, b) => b.n - a.n || a.city.name.localeCompare(b.city.name));
  return (
    <div className={className}>
      <ul className="grid gap-x-10 gap-y-4 @xl:grid-cols-2 @4xl:grid-cols-3">
        {rows.map((r) => {
          const inside = known.filter((t) => t.city.country === r.code);
          return (
            <li key={r.code} className="min-w-0 text-sm">
              <p className="flex items-baseline justify-between gap-3">
                <span className="truncate font-medium">{r.name}</span>
                <span className="text-(--r-muted) tabular-nums">
                  {inside.some((t) => hereIn.includes(t.id)) && <span className="mr-2 text-(--r-text)">here now</span>}
                  {r.n}
                </span>
              </p>
              <span aria-hidden className="mt-1.5 block h-[3px] overflow-hidden rounded-full bg-[color-mix(in_oklab,var(--r-text)_9%,transparent)]">
                <span className="block h-full rounded-full bg-(--r-light)" style={{ width: `${(r.n / rows[0].n) * 100}%` }} />
              </span>
              {inside.length > 0 && <p className="mt-1.5 truncate text-xs text-(--r-muted)">{inside.slice(0, 4).map((t) => t.city.name).join(", ")}{inside.length > 4 && ` and ${inside.length - 4} more`}</p>}
            </li>
          );
        })}
      </ul>
      {unknown > 0 && <p className="mt-5 text-xs text-(--r-muted)">{count(unknown, "fan")} on your list {unknown === 1 ? "hasn't" : "haven't"} said where they are.</p>}
    </div>
  );
}
