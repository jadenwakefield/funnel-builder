"use client";

import { ArrowDown, Check, ChevronsUpDown, Mail, Search, X } from "lucide-react";
import { useDeferredValue, useMemo, useState, type ReactNode } from "react";
import { Face } from "@/components/shell/face";
import { Tile, TileLabel } from "@/components/shell/tile";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import type { FanRow } from "@/lib/fans";
import { newEmail } from "../emails/actions";

// The email list: how many, whether it's growing, which countries they're in, and
// everyone on it. One search, and two filters that only show when they'd help.
// Countries, not cities: the form asks for a country (src/lib/where.ts).

const dateFmt = new Intl.DateTimeFormat("en-AU", { day: "numeric", month: "short", year: "numeric", timeZone: "Australia/Sydney" });
const shortFmt = new Intl.DateTimeFormat("en-AU", { day: "numeric", month: "short", timeZone: "Australia/Sydney" });
const num = (n: number) => n.toLocaleString("en-AU");
const PAGE = 100; // rows drawn at once, so a long list stays quick
const DAY = 86_400_000;

export type ListedFan = Omit<FanRow, "consent">;
type Show = "all" | "new" | "music" | "left";

export function FanList({ fans, now }: { fans: ListedFan[]; now: number }) {
  const [query, setQuery] = useState("");
  const [show, setShow] = useState<Show>("all");
  const [country, setCountry] = useState("");
  const [from, setFrom] = useState("");
  const [oldest, setOldest] = useState(false);
  const [rows, setRows] = useState(PAGE);
  const [open, setOpen] = useState<ListedFan | null>(null);
  const words = useDeferredValue(query).trim().toLowerCase();

  const on = useMemo(() => fans.filter((f) => !f.unsubscribedAt), [fans]);
  const places = useMemo(() => tally(on.map((f) => f.country)), [on]);
  const sources = useMemo(() => tally(on.map((f) => f.funnel)), [on]);
  const fresh = useMemo(() => on.filter((f) => now - Date.parse(f.joinedAt) < 7 * DAY).length, [on, now]);
  const musicians = on.filter((f) => f.makesMusic).length;
  const left = fans.length - on.length;
  const unknown = on.length - places.reduce((n, p) => n + p.n, 0);

  const found = useMemo(() => {
    const list = fans.filter(
      (f) =>
        (show === "left" ? !!f.unsubscribedAt : !f.unsubscribedAt || (show === "all" && !!words)) &&
        (show !== "new" || now - Date.parse(f.joinedAt) < 7 * DAY) &&
        (show !== "music" || f.makesMusic) &&
        (!country || f.country === country) &&
        (!from || f.funnel === from) &&
        (!words || [f.email, f.name, f.phone, f.country, f.city, f.funnel].some((v) => (v ?? "").toLowerCase().includes(words))),
    );
    return oldest ? list.toReversed() : list;
  }, [fans, show, country, from, words, oldest, now]);

  const tabs: [Show, string, number][] = [["all", "Everyone", on.length], ["new", "New this week", fresh], ...(musicians ? [["music", "Makes music", musicians] as [Show, string, number]] : []), ...(left ? [["left", "Left", left] as [Show, string, number]] : [])];

  return (
    <div className="space-y-5">
      <div className="grid gap-5 lg:grid-cols-3">
        <Tile className="min-h-56 justify-between">
          <TileLabel>On your list</TileLabel>
          <div>
            <p className="font-title text-[4rem] leading-[0.9] font-semibold tracking-tight tabular-nums">{num(on.length)}</p>
            <p className="mt-3 text-sm text-muted-foreground">{fresh ? `${num(fresh)} joined in the last 7 days` : "Nobody new in the last 7 days"}</p>
          </div>
        </Tile>
        <Tile className="min-h-56">
          <TileLabel>Last 30 days</TileLabel>
          <Joined dates={on.map((f) => Date.parse(f.joinedAt))} now={now} />
        </Tile>
        <Tile className="min-h-56">
          <TileLabel aside={country && <Clear onClick={() => setCountry("")}>Show all</Clear>}>Countries</TileLabel>
          {places.length ? (
            <ul className="mt-3 -mb-1 flex flex-1 flex-col justify-center gap-0.5">
              {places.slice(0, 4).map((p) => (
                <li key={p.name}>
                  <button type="button" aria-pressed={country === p.name} onClick={() => setCountry(country === p.name ? "" : p.name)} className="group -mx-2 block w-[calc(100%+1rem)] rounded-lg px-2 py-1.5 text-left text-sm transition-colors hover:bg-foreground/[0.05] aria-pressed:bg-foreground/[0.08]">
                    <span className="flex items-baseline justify-between gap-3">
                      <span className="min-w-0 truncate font-medium">{p.name}</span>
                      <span className="text-muted-foreground tabular-nums">{num(p.n)}</span>
                    </span>
                    <span aria-hidden className="mt-1.5 block h-[3px] overflow-hidden rounded-full bg-foreground/[0.08]">
                      <span className="block h-full rounded-full bg-chart-1" style={{ width: `${(p.n / places[0].n) * 100}%` }} />
                    </span>
                  </button>
                </li>
              ))}
              {(places.length > 4 || unknown > 0) && (
                <li className="pt-2 text-[0.8125rem] text-muted-foreground">
                  {[places.length > 4 && `${num(places.length - 4)} more ${places.length === 5 ? "country" : "countries"}`, unknown > 0 && `${num(unknown)} haven't said`].filter(Boolean).join(", ")}
                </li>
              )}
            </ul>
          ) : (
            <p className="my-auto text-sm text-pretty text-muted-foreground">When fans pick their country on your form, it shows here.</p>
          )}
        </Tile>
      </div>

      <section aria-label="Everyone on your list" className="tile overflow-hidden">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-3 border-b p-4 md:px-6">
          <label className="relative min-w-56 flex-1">
            <span className="sr-only">Search your list</span>
            <Search className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search by name or email"
              className="h-10 w-full rounded-full border border-input bg-background/40 pr-4 pl-10 text-base outline-none focus:border-ring focus:ring-3 focus:ring-ring/30 sm:text-sm"
            />
          </label>
          <div role="group" aria-label="Show" className="flex gap-1 rounded-full bg-foreground/[0.05] p-1">
            {tabs.map(([key, label, n]) => (
              <button key={key} type="button" aria-pressed={show === key} onClick={() => setShow(key)} className="h-8 rounded-full px-3.5 text-[0.8125rem] font-medium text-muted-foreground transition-colors hover:text-foreground aria-pressed:bg-foreground aria-pressed:text-background">
                {label} <span className="tabular-nums opacity-60">{num(n)}</span>
              </button>
            ))}
          </div>
          {places.length > 1 && <Filter label="Any country" value={country} options={places} onPick={setCountry} />}
          {sources.length > 1 && <Filter label="Any page" value={from} options={sources} onPick={setFrom} />}
        </div>

        <div className="grid grid-cols-[minmax(0,1fr)_auto] gap-4 px-4 pt-3 pb-2 text-xs font-medium text-muted-foreground md:grid-cols-[minmax(0,2.2fr)_minmax(0,1.2fr)_minmax(0,1.4fr)_7rem] md:px-6">
          <span role="status">{words || country || from || show !== "all" ? `${num(found.length)} found` : "Name"}</span>
          <span className="hidden md:block">Country</span>
          <span className="hidden md:block">Joined from</span>
          <button type="button" onClick={() => setOldest(!oldest)} className="flex items-center justify-end gap-1 hover:text-foreground" aria-label={oldest ? "Joined, oldest first" : "Joined, newest first"}>
            Joined <ArrowDown className={`size-3 transition-transform ${oldest ? "rotate-180" : ""}`} aria-hidden />
          </button>
        </div>
        <ul data-fan-rows>
          {found.slice(0, rows).map((f) => (
            <li key={f.id} className="border-t border-foreground/[0.05]">
              <button
                type="button"
                onClick={() => setOpen(f)}
                className={`grid w-full grid-cols-[minmax(0,1fr)_auto] items-center gap-4 px-4 py-3 text-left text-sm transition-colors hover:bg-foreground/[0.04] focus-visible:outline-offset-[-2px] md:grid-cols-[minmax(0,2.2fr)_minmax(0,1.2fr)_minmax(0,1.4fr)_7rem] md:px-6 ${f.unsubscribedAt ? "opacity-60" : ""}`}
              >
                <span className="flex min-w-0 items-center gap-3.5">
                  <Face name={f.name || f.email} />
                  <span className="min-w-0">
                    <span className="flex items-center gap-2">
                      <span className="truncate font-medium">{f.name || f.email.split("@")[0]}</span>
                      <Tags f={f} />
                    </span>
                    <span className="block truncate text-[0.8125rem] text-muted-foreground">{f.email}</span>
                  </span>
                </span>
                <span className="hidden min-w-0 md:block">
                  <span className="block truncate">{f.country ?? (f.city || <span className="text-muted-foreground">Not said</span>)}</span>
                  {f.country && f.city && f.city !== f.country && <span className="block truncate text-[0.8125rem] text-muted-foreground">{f.city}</span>}
                </span>
                <span className="hidden truncate text-muted-foreground md:block">{f.funnel}</span>
                <span className="text-right whitespace-nowrap text-muted-foreground tabular-nums">{ago(f.joinedAt, now)}</span>
              </button>
            </li>
          ))}
        </ul>
        {found.length === 0 && (
          <div className="border-t border-foreground/[0.05] px-6 py-14 text-center">
            <p className="font-medium">Nobody here</p>
            <p className="mt-1 text-sm text-muted-foreground">{words ? "Nobody on your list matches that." : "Nobody matches those filters."}</p>
          </div>
        )}
        {found.length > rows && (
          <div className="border-t border-foreground/[0.05] p-3 text-center">
            <Button variant="ghost" size="sm" onClick={() => setRows(rows + PAGE)}>
              Show {num(Math.min(PAGE, found.length - rows))} more
            </Button>
          </div>
        )}
      </section>

      <Dialog open={!!open} onOpenChange={(o) => !o && setOpen(null)}>
        {open && <FanCard f={open} />}
      </Dialog>
    </div>
  );
}

function FanCard({ f }: { f: ListedFan }) {
  const facts: [string, ReactNode][] = [
    ["Joined", dateFmt.format(new Date(f.joinedAt))],
    ["From", f.funnel ?? "Your page"],
    ["Country", f.country ?? "Not said"],
    ...(f.city ? [["City", f.city] as [string, ReactNode]] : []),
    ...(f.phone ? [["Mobile", f.phone] as [string, ReactNode]] : []),
    ...(f.makesMusic ? [["Makes music", "Yes"] as [string, ReactNode]] : []),
    ...(f.unsubscribedAt ? [["Left", dateFmt.format(new Date(f.unsubscribedAt))] as [string, ReactNode]] : []),
  ];
  return (
    <DialogContent data-fan-card>
      <DialogHeader className="items-center text-center sm:text-center">
        <Face name={f.name || f.email} size="size-16 text-xl" />
        <DialogTitle className="pt-2 text-xl">{f.name || f.email.split("@")[0]}</DialogTitle>
        <DialogDescription className="break-all">{f.email}</DialogDescription>
      </DialogHeader>
      <dl className="divide-y divide-foreground/[0.07] rounded-2xl bg-foreground/[0.035] px-4 text-sm">
        {facts.map(([k, v]) => (
          <div key={k} className="flex justify-between gap-6 py-2.5">
            <dt className="text-muted-foreground">{k}</dt>
            <dd className="text-right font-medium">{v}</dd>
          </div>
        ))}
      </dl>
      {!f.unsubscribedAt && f.reachable ? (
        <form action={newEmail}>
          <input type="hidden" name="fan" value={f.id} />
          <Button type="submit" className="w-full font-semibold">
            <Mail aria-hidden /> Write to {f.name || "them"}
          </Button>
        </form>
      ) : (
        <p className="text-center text-sm text-muted-foreground">{f.unsubscribedAt ? "They've left your list, so you can't email them." : "Their address doesn't work, so emails can't reach them."}</p>
      )}
    </DialogContent>
  );
}

function Tags({ f }: { f: ListedFan }) {
  const tag = "shrink-0 rounded-full px-2 py-0.5 text-[0.6875rem] leading-4 font-medium";
  return (
    <>
      {f.makesMusic && <span className={`${tag} bg-chart-2/15`}>Makes music</span>}
      {f.unsubscribedAt && <span className={`${tag} bg-foreground/10 text-muted-foreground`}>Left</span>}
      {!f.reachable && !f.unsubscribedAt && <span className={`${tag} bg-warn/15`}>Address doesn&apos;t work</span>}
    </>
  );
}

const Clear = ({ children, onClick }: { children: ReactNode; onClick: () => void }) => (
  <button type="button" onClick={onClick} className="rounded-sm text-[0.8125rem] font-medium text-muted-foreground hover:text-foreground">
    {children}
  </button>
);

function Filter({ label, value, options, onPick }: { label: string; value: string; options: { name: string; n: number }[]; onPick: (v: string) => void }) {
  return (
    <span className="flex items-center">
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <button type="button" className={`flex h-10 max-w-52 items-center gap-2 rounded-full border px-4 text-[0.8125rem] font-medium transition-colors ${value ? "border-foreground/40 bg-foreground/[0.08]" : "border-input text-muted-foreground hover:text-foreground"}`}>
            <span className="truncate">{value || label}</span>
            <ChevronsUpDown className="size-3.5 shrink-0 opacity-60" aria-hidden />
          </button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="max-h-80 min-w-56 overflow-y-auto">
          <DropdownMenuItem onSelect={() => onPick("")}>{label}</DropdownMenuItem>
          {options.map((o) => (
            <DropdownMenuItem key={o.name} onSelect={() => onPick(o.name)} className="justify-between gap-6">
              <span className="flex min-w-0 items-center gap-2">
                <span className="truncate">{o.name}</span>
                {value === o.name && <Check className="size-3.5" aria-hidden />}
              </span>
              <span className="text-muted-foreground tabular-nums">{num(o.n)}</span>
            </DropdownMenuItem>
          ))}
        </DropdownMenuContent>
      </DropdownMenu>
      {value && (
        <button type="button" onClick={() => onPick("")} aria-label={`Clear ${value}`} className="-ml-1 grid size-9 place-items-center rounded-full text-muted-foreground hover:text-foreground">
          <X className="size-4" aria-hidden />
        </button>
      )}
    </span>
  );
}

// A bar for each of the last 30 days. Point at one and it says how many.
function Joined({ dates, now }: { dates: number[]; now: number }) {
  const [at, setAt] = useState<number | null>(null);
  const days = useMemo(() => {
    const n = Array<number>(30).fill(0);
    for (const d of dates) {
      const back = Math.floor((now - d) / DAY);
      if (back >= 0 && back < 30) n[29 - back]++;
    }
    return n;
  }, [dates, now]);
  const top = Math.max(1, ...days);
  const total = days.reduce((a, b) => a + b, 0);
  return (
    <figure className="flex flex-1 flex-col">
      <p className="mt-2 flex items-baseline gap-2">
        <span className="font-title text-[2rem] leading-none font-semibold tracking-tight tabular-nums">{at == null ? `${total ? "+" : ""}${num(total)}` : num(days[at])}</span>
        <span className="text-sm text-muted-foreground">{at == null ? (total === 1 ? "new fan" : "new fans") : shortFmt.format(new Date(now - (29 - at) * DAY))}</span>
      </p>
      <div role="img" aria-label={`${total} new fans in the last 30 days`} className="mt-4 flex min-h-20 flex-1 items-end gap-[3px]" onPointerLeave={() => setAt(null)}>
        {days.map((n, i) => (
          <span key={i} onPointerEnter={() => setAt(i)} className="flex h-full flex-1 items-end">
            <span className={`w-full rounded-[3px] transition-colors ${n ? (at === i ? "bg-chart-1" : "bg-chart-1/70") : "bg-foreground/10"}`} style={{ height: n ? `${Math.max(10, (n / top) * 100)}%` : "3px" }} />
          </span>
        ))}
      </div>
    </figure>
  );
}

const tally = (all: (string | null)[]) => {
  const n = new Map<string, number>();
  for (const v of all) if (v) n.set(v, (n.get(v) ?? 0) + 1);
  return [...n].map(([name, n]) => ({ name, n })).sort((a, b) => b.n - a.n || a.name.localeCompare(b.name));
};

function ago(at: string, now: number) {
  const d = Math.floor((now - Date.parse(at)) / DAY);
  return d < 1 ? "Today" : d === 1 ? "Yesterday" : d < 7 ? `${d} days ago` : d < 300 ? shortFmt.format(new Date(at)) : dateFmt.format(new Date(at));
}
