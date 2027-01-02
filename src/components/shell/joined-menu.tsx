"use client";

// The builder inside Artist OS: the same menu, name and tabs as the rest of the
// app, with Funnels folded open (docs/ONE-APP-PLAN.md, Step A). The rows come from
// Artist OS with each sign-in (src/lib/artist-os/menu.ts), so there's no second copy
// to keep in step. Links over there are plain links; the builder's own are next/link.

import { BookUser, Briefcase, CalendarDays, ChartColumn, ChevronRight, Disc3, Ellipsis, ExternalLink, Funnel, Gift, Heart, House, Lightbulb, LogOut, Map as MapIcon, PanelLeft, Repeat, Search, Settings, Sparkles, Target, Users, UsersRound, Lock, MicVocal, type LucideIcon } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { APP_NAME } from "@/lib/app-name";
import { signOut } from "@/app/actions/auth";
import { Button } from "@/components/ui/button";
import { CommandGroup, CommandItem, CommandShortcut } from "@/components/ui/command";
import { HIDE_COOKIE, type Menu, type SentRow } from "@/lib/artist-os/menu";
import { pageHere } from "@/lib/artist-os/places";
import { cn } from "@/lib/utils";
import { ADMIN, FUNNEL_ROWS, isHere } from "./nav";

export type Joined = { menu: Menu; today: string };

const ICONS: Record<string, LucideIcon> = {
  home: House, releases: Disc3, numbers: ChartColumn, identity: Sparkles, fans: Heart, offers: Gift, goals: Target, routines: Repeat, lessons: Lightbulb,
  settings: Settings, week: CalendarDays, program: MapIcon, artists: Users, why: Lock, opportunities: Briefcase, community: UsersRound, funnels: Funnel, stage: MicVocal, databases: BookUser,
};
const Icon = ({ name, className }: { name: string; className?: string }) => {
  const I = ICONS[name] ?? Disc3;
  return <I className={className} aria-hidden />;
};

// The same rows, to the pixel, as sosa-portal src/components/shell/app-shell.tsx.
const ROW = "flex h-10 shrink-0 items-center gap-3 rounded-md px-2.5 text-[0.9375rem] transition-colors short:h-7";
const SUB_ROW = "ml-[1.875rem] flex h-8 shrink-0 items-center gap-2 rounded-md px-2.5 text-sm transition-colors short:h-7";
const ROW_ON = "bg-accent font-medium text-foreground";
const ROW_OFF = "text-muted-foreground hover:bg-accent/60 hover:text-foreground";

// "12 days", "Tomorrow", "Today", "Out" or "No date".
function daysLabel(date: string | null, today: string) {
  if (!date) return "No date";
  const d = Math.round((Date.parse(date) - Date.parse(today)) / 86_400_000);
  return d > 1 ? `${d} days` : d === 1 ? "Tomorrow" : d === 0 ? "Today" : "Out";
}

export function Monogram({ seal }: { seal: boolean }) {
  return seal ? (
    <span aria-hidden className="grid size-7 place-items-center rounded-full bg-gold font-title text-sm font-extrabold text-primary-foreground ring-2 ring-gold/30">
      S
    </span>
  ) : (
    <span aria-hidden className="grid size-7 place-items-center rounded-lg bg-foreground text-background">
      <Disc3 className="size-4" />
    </span>
  );
}

export const HomeLink = ({ menu, className }: { menu: Menu; className?: string }) => (
  <a href={`${menu.home}/home`} className={cn("flex items-center gap-2.5 rounded-md", className)}>
    <Monogram seal={menu.seal} />
    <span className="font-title text-lg font-semibold tracking-tight">{APP_NAME}</span>
  </a>
);

// A row that leads back to Artist OS, out to a page of its own, or to a page here
// that isn't under Funnels (on: how that one looks while they're on it).
function Away({ row, home, className, on, onPress, children }: { row: SentRow; home: string; className?: string; on?: string; onPress?: () => void; children?: ReactNode }) {
  const here = pageHere(row.h);
  const current = isHere(usePathname(), here ?? "-");
  if (here)
    return (
      <Link href={here} onClick={onPress} aria-current={current ? "page" : undefined} className={cn(className, current && on)}>
        {children}
      </Link>
    );
  if (row.x)
    return (
      <a href={row.h} target="_blank" rel="noopener noreferrer" className={className}>
        {children}
        <ExternalLink className="ml-auto size-3.5" aria-hidden />
        <span className="sr-only">(opens in a new tab)</span>
      </a>
    );
  return (
    <a href={`${home}${row.h}`} className={className}>
      {children}
    </a>
  );
}

export function JoinedSide({ menu, today, admin, unread, onSearch }: Joined & { admin: ReactNode; unread: ReactNode; onSearch: () => void }) {
  const pathname = usePathname();
  const [open, setOpen] = useState(!menu.hidden);
  const [picked, setRow] = useState<string | null>(); // one folded row open at a time
  const inFunnels = !menu.rows.some((r) => isHere(pathname, pageHere(r.h) ?? "-"));
  const row = picked === undefined ? (inFunnels ? "Funnels" : null) : picked;
  const toggled = useRef(false);
  const list = useRef<HTMLElement>(null);
  const toggle = () => {
    toggled.current = true;
    setOpen(!open);
    document.cookie = `${HIDE_COOKIE}=${open ? "hidden" : "open"}; path=/; max-age=31536000; samesite=lax`;
  };
  // The button moves when it's pressed; the keyboard stays on it.
  useEffect(() => {
    if (toggled.current) document.querySelector<HTMLElement>("[data-menu-toggle]")?.focus({ preventScroll: true });
    toggled.current = false;
  }, [open]);
  // A short window scrolls the list: keep the page they're on in sight.
  useEffect(() => {
    list.current?.querySelector('[aria-current="page"]')?.scrollIntoView({ block: "nearest" });
  }, [pathname, open]);

  const button = (label: string, className?: string) => (
    <Button type="button" variant="ghost" size="icon" className={className} onClick={toggle} aria-expanded={open} aria-label={label} title={label} data-menu-toggle>
      <PanelLeft className="text-muted-foreground" />
    </Button>
  );
  if (!open) return <div data-menu-hidden>{button("Show menu", "fixed top-3 left-3 z-20 hidden md:inline-flex")}</div>;

  return (
    <aside aria-label="Menu" data-side-menu className="sticky top-0 hidden h-dvh w-64 shrink-0 flex-col border-r md:flex">
      <div className="flex items-center justify-between py-3 pr-3 pl-5 short:py-1.5">
        <HomeLink menu={menu} />
        <div className="flex items-center">
          <Button variant="ghost" size="icon" onClick={onSearch} aria-label="Search or jump to (Ctrl+K)" title="Search (Ctrl+K)">
            <Search className="text-muted-foreground" />
          </Button>
          {button("Hide menu")}
        </div>
      </div>
      <nav ref={list} aria-label="Main" className="flex min-h-0 flex-1 flex-col gap-0.5 overflow-y-auto px-3 pb-2 fade-more [scrollbar-width:thin] short:gap-0">
        {menu.rows.map((r) => {
          if (!r.f && !r.r)
            return (
              <div key={r.l} className="flex flex-col gap-0.5 short:gap-0">
                <Away row={r} home={menu.home} className={cn(ROW, ROW_OFF)} on={ROW_ON}>
                  <Icon name={r.i} className="size-[18px]" /> {r.l}
                </Away>
                {r.h === "/release" &&
                  menu.releases.slice(0, 2).map((rel) => (
                    <a key={rel.h} href={`${menu.home}${rel.h}`} className={cn(SUB_ROW, ROW_OFF)}>
                      <span className="min-w-0 flex-1 truncate">{rel.t}</span>
                      <span className="shrink-0 text-xs tabular-nums">{daysLabel(rel.d, today)}</span>
                    </a>
                  ))}
              </div>
            );
          const isOpen = row === r.l;
          const id = `menu-${r.i}`;
          return (
            <div key={r.l} className="flex flex-col gap-0.5 short:gap-0">
              <button type="button" onClick={() => setRow(isOpen ? null : r.l)} aria-expanded={isOpen} aria-controls={id} className={cn(ROW, "text-left", r.f && inFunnels && !isOpen ? ROW_ON : ROW_OFF)}>
                <Icon name={r.i} className="size-[18px]" />
                {r.l}
                <ChevronRight className={cn("ml-auto size-4 transition-transform motion-reduce:transition-none", isOpen && "rotate-90")} aria-hidden />
              </button>
              <div id={id} hidden={!isOpen} className="flex flex-col gap-0.5 short:gap-0">
                {r.f
                  ? FUNNEL_ROWS.map((i) => {
                      const on = isHere(pathname, i.href);
                      return (
                        <Link key={i.href} href={i.href} aria-current={on ? "page" : undefined} className={cn(SUB_ROW, on ? ROW_ON : ROW_OFF)}>
                          {i.label}
                          {i.href === "/inbox" && unread}
                        </Link>
                      );
                    })
                  : r.r!.map((s) => (
                      <Away key={s.l} row={s} home={menu.home} className={cn(SUB_ROW, ROW_OFF)}>
                        {s.l}
                      </Away>
                    ))}
              </div>
            </div>
          );
        })}
      </nav>
      <div className="flex flex-col gap-0.5 border-t px-3 py-2 short:gap-0 short:py-1">
        {admin}
        {menu.foot.map((r) => (
          <Away key={r.l} row={r} home={menu.home} className={cn(ROW, ROW_OFF)}>
            <Icon name={r.i} className="size-[18px]" /> {r.l}
          </Away>
        ))}
        <div role="group" aria-label="Your account" className="flex h-10 items-center gap-3 pl-2 short:h-8">
          <span aria-hidden className="grid size-6 shrink-0 place-items-center rounded-full bg-secondary text-xs font-semibold">
            {menu.name.charAt(0).toUpperCase() || "?"}
          </span>
          <span className="min-w-0 flex-1 truncate text-sm">{menu.name || "Your account"}</span>
          <form action={signOut}>
            <Button type="submit" variant="ghost" size="sm" className="text-muted-foreground">
              <LogOut aria-hidden /> Sign out
            </Button>
          </form>
        </div>
      </div>
    </aside>
  );
}

export const AdminLink = () => {
  const on = isHere(usePathname(), ADMIN.href);
  return (
    <Link href={ADMIN.href} aria-current={on ? "page" : undefined} className={cn(ROW, on ? ROW_ON : ROW_OFF)}>
      <ADMIN.icon className="size-[18px]" aria-hidden /> {ADMIN.label}
    </Link>
  );
};

// ---------- phones ---------------------------------------------------------------

const flat = (menu: Menu) => [...menu.rows, ...menu.foot].flatMap((r) => r.r ?? [r]);
const TAB = "flex w-full flex-col items-center gap-1 px-1 pt-2 pb-2.5 text-[11px]";

// Artist OS's own tabs. Everything in Funnels is under More, so that's lit here.
export function JoinedTabs({ menu, onMore }: { menu: Menu; onMore: () => void }) {
  return (
    <ul className="grid grid-cols-5">
      {menu.tabs.map((h) => {
        const r = flat(menu).find((x) => x.h === h);
        return r ? (
          <li key={h}>
            <a href={`${menu.home}${h}`} className={cn(TAB, "text-muted-foreground")}>
              <Icon name={r.i} className="size-5" /> <span className="truncate">{r.l === "Your brand" ? "Brand" : r.l}</span>
            </a>
          </li>
        ) : null;
      })}
      <li>
        <button type="button" onClick={onMore} className={cn(TAB, "font-semibold text-foreground")}>
          <Ellipsis className="size-5" aria-hidden /> More
        </button>
      </li>
    </ul>
  );
}

export function JoinedMore({ menu, close }: { menu: Menu; close: () => void }) {
  const pathname = usePathname();
  const line = "flex h-11 items-center gap-3 rounded-md px-3 hover:bg-accent";
  const rest = flat(menu).filter((r) => !r.f && !menu.tabs.includes(r.h ?? ""));
  return (
    <div className="mx-auto w-full max-w-lg overflow-y-auto px-4 pb-4">
      <h3 className="px-3 pb-1 text-sm font-medium text-muted-foreground">Funnels</h3>
      <ul className="grid gap-0.5">
        {FUNNEL_ROWS.map((i) => {
          const on = isHere(pathname, i.href);
          return (
            <li key={i.href}>
              <Link href={i.href} onClick={close} aria-current={on ? "page" : undefined} className={cn(line, on && "bg-accent font-medium")}>
                <i.icon className="size-4 text-muted-foreground" aria-hidden /> {i.label}
              </Link>
            </li>
          );
        })}
      </ul>
      <ul className="mt-3 grid gap-0.5 border-t pt-3">
        {rest.map((r) => (
          <li key={r.l}>
            <Away row={r} home={menu.home} className={line} on="bg-accent font-medium" onPress={close}>
              <Icon name={r.i} className="size-4 text-muted-foreground" /> {r.l}
            </Away>
          </li>
        ))}
      </ul>
    </div>
  );
}

// ---------- search ---------------------------------------------------------------

export function JoinedJump({ menu, today, go }: Joined & { go: (href: string) => void }) {
  const away = (r: SentRow) => (pageHere(r.h) ? go(pageHere(r.h)!) : r.x ? window.open(r.h, "_blank", "noopener,noreferrer") : window.location.assign(`${menu.home}${r.h}`));
  return (
    <>
      <CommandGroup heading="Funnels">
        {FUNNEL_ROWS.map((i) => (
          <CommandItem key={i.href} value={`${i.label} funnels ${i.about}`} onSelect={() => go(i.href)}>
            <i.icon /> {i.label}
            <CommandShortcut>{i.about}</CommandShortcut>
          </CommandItem>
        ))}
      </CommandGroup>
      <CommandGroup heading="Go to">
        {flat(menu)
          .filter((r) => !r.f)
          .map((r) => (
            <CommandItem key={r.l} value={`${r.l} artist os`} onSelect={() => away(r)}>
              <Icon name={r.i} /> {r.l}
            </CommandItem>
          ))}
      </CommandGroup>
      {menu.releases.length > 0 && (
        <CommandGroup heading="Releases">
          {menu.releases.map((r) => (
            <CommandItem key={r.h} value={`release ${r.t} ${r.h}`} onSelect={() => window.location.assign(`${menu.home}${r.h}`)}>
              <Disc3 /> <span className="truncate">{r.t}</span>
              <CommandShortcut>{daysLabel(r.d, today)}</CommandShortcut>
            </CommandItem>
          ))}
        </CommandGroup>
      )}
    </>
  );
}
