"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState, type KeyboardEvent, type PointerEvent } from "react";
import type { Day } from "@/lib/analytics/report";

const name = (day: string, long = false) =>
  new Date(`${day}T00:00:00Z`).toLocaleDateString("en-AU", { timeZone: "UTC", day: "numeric", month: "short", ...(long && { weekday: "short" }) });
const people = (n: number) => `${n.toLocaleString("en-AU")} ${n === 1 ? "visitor" : "visitors"}`;

// A clean top for the axis, always even so the middle line is a whole number.
function niceTop(max: number): number {
  const step = 10 ** Math.max(0, Math.floor(Math.log10(Math.max(1, max))));
  return [1, 2, 3, 4, 6, 8, 10].map((m) => m * step).find((v) => v >= max && v % 2 === 0) ?? max;
}

// Visitors a day, one column each. Point at a day (or use the arrow keys) for
// its number; the table under it has every number too.
export function DayChart({ days }: { days: Day[] }) {
  const [at, setAt] = useState<number | null>(null);
  const top = niceTop(Math.max(...days.map((d) => d.visitors)));
  const shown = at === null ? null : days[at];

  const onMove = (e: PointerEvent<HTMLDivElement>) => {
    const box = e.currentTarget.getBoundingClientRect();
    setAt(Math.min(days.length - 1, Math.max(0, Math.floor(((e.clientX - box.left) / box.width) * days.length))));
  };
  const onKey = (e: KeyboardEvent) => {
    const step = e.key === "ArrowLeft" ? -1 : e.key === "ArrowRight" ? 1 : 0;
    if (!step) return;
    e.preventDefault();
    setAt((i) => Math.min(days.length - 1, Math.max(0, (i ?? days.length) + step)));
  };

  return (
    <div>
      <div className="flex gap-2">
        <div aria-hidden className="relative w-8 shrink-0 text-right text-xs text-muted-foreground tabular-nums">
          {[top, top / 2, 0].map((v, i) => (
            <span key={v} className="absolute right-0 -translate-y-1/2" style={{ top: `${i * 50}%` }}>
              {v.toLocaleString("en-AU")}
            </span>
          ))}
        </div>
        <div
          role="group"
          tabIndex={0}
          aria-label="Visitors a day. Use the left and right arrow keys to read each day."
          onPointerMove={onMove}
          onPointerDown={onMove}
          onPointerLeave={(e) => e.pointerType === "mouse" && setAt(null)}
          onKeyDown={onKey}
          onBlur={() => setAt(null)}
          className="relative h-40 min-w-0 flex-1 touch-pan-y rounded-sm outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-4 focus-visible:ring-offset-background"
        >
          {[0, 50, 100].map((y) => (
            <span key={y} aria-hidden className={`absolute inset-x-0 h-px ${y === 100 ? "bg-foreground/20" : "bg-foreground/[0.07]"}`} style={{ top: `${y}%` }} />
          ))}
          <div aria-hidden className="absolute inset-0 flex items-end">
            {days.map((d, i) => (
              <span key={d.day} className="flex h-full min-w-0 flex-1 items-end justify-center px-px">
                <span
                  className={`w-full max-w-6 rounded-t bg-chart-2 transition-opacity ${at !== null && at !== i ? "opacity-45" : ""}`}
                  style={{ height: `${(d.visitors / top) * 100}%`, minHeight: d.visitors ? 2 : 0 }}
                />
              </span>
            ))}
          </div>
          {shown && at !== null && (
            <p
              aria-hidden
              className="pointer-events-none absolute -top-2 z-10 -translate-y-full rounded-md border bg-popover px-2.5 py-1.5 text-xs whitespace-nowrap text-muted-foreground shadow-lg"
              style={at < days.length / 2 ? { left: `${(at / days.length) * 100}%` } : { right: `${((days.length - 1 - at) / days.length) * 100}%` }}
            >
              <strong className="text-sm font-semibold text-foreground">{people(shown.visitors)}</strong>, {name(shown.day, true)}
            </p>
          )}
          <span className="sr-only" aria-live="polite">
            {shown ? `${name(shown.day, true)}: ${people(shown.visitors)}` : ""}
          </span>
        </div>
      </div>
      <div aria-hidden className="mt-2 flex justify-between pl-10 text-xs text-muted-foreground">
        <span>{name(days[0].day)}</span>
        <span>{name(days[Math.floor((days.length - 1) / 2)].day)}</span>
        <span>{name(days[days.length - 1].day)}</span>
      </div>
      <details className="mt-3 text-sm">
        <summary className="w-fit cursor-pointer text-muted-foreground hover:text-foreground">See the numbers</summary>
        <div className="mt-2 max-h-60 overflow-y-auto rounded-md border">
          <table className="w-full text-left tabular-nums">
            <caption className="sr-only">Visitors a day, newest first</caption>
            <tbody className="divide-y">
              {[...days].reverse().map((d) => (
                <tr key={d.day}>
                  <th scope="row" className="px-3 py-1.5 font-normal">
                    {name(d.day, true)}
                  </th>
                  <td className="px-3 py-1.5 text-right">{d.visitors.toLocaleString("en-AU")}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </div>
  );
}

// Tells the server which time zone the artist is in, so "today" is their today.
export function RememberZone({ current }: { current: string }) {
  const router = useRouter();
  useEffect(() => {
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
    if (!tz || tz === current || document.cookie.includes(`tz=${tz}`)) return;
    document.cookie = `tz=${tz}; path=/; max-age=31536000; samesite=lax`;
    router.refresh();
  }, [current, router]);
  return null;
}
