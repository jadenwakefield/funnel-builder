"use client";

// The frame around every artist's page: the same left menu as Artist OS from
// 768px, tabs along the bottom on a phone, and Ctrl+K to jump anywhere. Whoever
// came in from Artist OS gets that menu itself (joined-menu.tsx).

import { ChevronRight, Ellipsis, Layers, LogOut, Plus, Search } from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { Suspense, use, useEffect, useState, type ReactNode } from "react";
import { signOut } from "@/app/actions/auth";
import { Button } from "@/components/ui/button";
import { CommandDialog, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { Drawer, DrawerContent, DrawerDescription, DrawerHeader, DrawerTitle } from "@/components/ui/drawer";
import { cn } from "@/lib/utils";
import { AdminLink, HomeLink, JoinedJump, JoinedMore, JoinedSide, JoinedTabs, type Joined } from "./joined-menu";
import { ADMIN, EXTRAS, isHere, MAIN, SETTINGS, type NavItem } from "./nav";

export type ShellData = { name: string; unread: number; admin: boolean; funnels: { id: string; name: string }[] };

const ROW = "flex h-10 shrink-0 items-center gap-3 rounded-md px-2.5 text-[0.9375rem] transition-colors short:h-9";
const ROW_ON = "bg-accent font-medium text-foreground";
const ROW_OFF = "text-muted-foreground hover:bg-accent/60 hover:text-foreground";

export function Mark({ className }: { className?: string }) {
  // Three pages, side by side: what a funnel is.
  return (
    <span aria-hidden className={cn("grid size-7 place-items-center rounded-lg bg-foreground text-background", className)}>
      <svg viewBox="0 0 16 16" className="size-4" fill="currentColor">
        <rect x="1" y="2" width="4" height="12" rx="1.1" />
        <rect x="6" y="2" width="4" height="12" rx="1.1" opacity=".62" />
        <rect x="11" y="2" width="4" height="12" rx="1.1" opacity=".32" />
      </svg>
    </span>
  );
}

type From = Promise<Joined | null>; // Artist OS's menu, or null

export function AppShell({ data, from, children }: { data: Promise<ShellData>; from: From; children: ReactNode }) {
  const [search, setSearch] = useState(false);
  const [more, setMore] = useState(false);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key.toLowerCase() === "k" && (e.metaKey || e.ctrlKey)) {
        e.preventDefault();
        setSearch((o) => !o);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  return (
    <div data-app className="group/shell min-h-dvh font-sans">
      <a href="#content" className="sr-only z-50 rounded-md bg-primary px-3 py-2 text-sm font-medium text-primary-foreground focus:not-sr-only focus:fixed focus:top-3 focus:left-3">
        Skip to content
      </a>
      <div className="flex min-h-dvh">
        {/* Which menu is known in a moment: an empty one until then, never the wrong one. */}
        <Suspense fallback={<div className="hidden w-64 shrink-0 border-r md:block" />}>
          <Side from={from} data={data} onSearch={() => setSearch(true)} />
        </Suspense>

        <div className="flex min-w-0 flex-1 flex-col">
          <header className="sticky top-0 z-30 flex items-center gap-2.5 border-b bg-background/85 px-4 py-2.5 backdrop-blur md:hidden">
            <Suspense>
              <TopMark from={from} />
            </Suspense>
            <Button variant="ghost" size="icon" className="ml-auto" onClick={() => setSearch(true)} aria-label="Search">
              <Search className="text-muted-foreground" />
            </Button>
          </header>
          <main id="content" tabIndex={-1} className="relative isolate w-full flex-1 overflow-x-clip px-4 pt-6 pb-28 outline-none md:px-8 md:pt-10 md:pb-20 md:group-has-[[data-menu-hidden]]/shell:pt-14">
            <div className="mx-auto max-w-[76rem]">{children}</div>
          </main>
        </div>
      </div>

      <nav aria-label="Main" className="fixed inset-x-0 bottom-0 z-30 border-t bg-background/90 pb-[env(safe-area-inset-bottom)] backdrop-blur md:hidden">
        <Suspense fallback={<div className="h-14" />}>
          <PhoneTabs from={from} onMore={() => setMore(true)} />
        </Suspense>
      </nav>
      <Drawer open={more} onOpenChange={setMore}>
        <DrawerContent>
          <DrawerHeader>
            <DrawerTitle>More</DrawerTitle>
            <DrawerDescription className="sr-only">Everything else</DrawerDescription>
          </DrawerHeader>
          <Suspense>
            <MoreList from={from} close={() => setMore(false)} />
          </Suspense>
          <form action={signOut} className="mx-auto w-full max-w-lg border-t px-4 py-3">
            <button type="submit" className="flex h-11 w-full items-center gap-3 rounded-md px-3 text-muted-foreground hover:bg-accent">
              <LogOut className="size-4" aria-hidden /> Sign out
            </button>
          </form>
        </DrawerContent>
      </Drawer>

      <CommandDialog open={search} onOpenChange={setSearch} title="Jump to" description="Find a funnel or a page" showCloseButton={false}>
        <CommandInput placeholder="Jump to a funnel or a page" />
        <CommandList className="pb-2">
          <CommandEmpty>Nothing by that name.</CommandEmpty>
          <Suspense>
            <Jump data={data} from={from} close={() => setSearch(false)} />
          </Suspense>
        </CommandList>
      </CommandDialog>
    </div>
  );
}

// ---------- parts ----------------------------------------------------------------

function Side({ from, data, onSearch }: { from: From; data: Promise<ShellData>; onSearch: () => void }) {
  const joined = use(from);
  if (joined)
    return (
      <JoinedSide
        {...joined}
        onSearch={onSearch}
        admin={
          <Suspense>
            <AdminRow data={data} joined />
          </Suspense>
        }
        unread={
          <Suspense>
            <Unread data={data} />
          </Suspense>
        }
      />
    );
  return (
    <aside aria-label="Menu" className="sticky top-0 hidden h-dvh w-64 shrink-0 flex-col border-r md:flex">
      <div className="flex items-center justify-between py-3 pr-3 pl-5">
        <Link href="/" className="flex items-center gap-2.5 rounded-md">
          <Mark />
          <span className="font-title text-lg font-semibold tracking-tight">Funnels</span>
        </Link>
        <Button variant="ghost" size="icon" onClick={onSearch} aria-label="Search or jump to (Ctrl+K)" title="Search (Ctrl+K)">
          <Search className="text-muted-foreground" />
        </Button>
      </div>
      <nav aria-label="Main" className="flex min-h-0 flex-1 flex-col gap-0.5 overflow-y-auto px-3 pt-2 pb-2">
        <Rows items={MAIN} data={data} />
        <Suspense fallback={<Fold here={false} open={false} />}>
          <ExtrasRow />
        </Suspense>
      </nav>
      <div className="flex flex-col gap-0.5 border-t px-3 py-2">
        <Rows items={[SETTINGS]} />
        <Suspense>
          <AdminRow data={data} />
        </Suspense>
        <div role="group" aria-label="Your account" className="flex h-10 items-center gap-3 pl-2">
          <Suspense fallback={<span className="flex-1" />}>
            <Who data={data} />
          </Suspense>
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

function TopMark({ from }: { from: From }) {
  const joined = use(from);
  if (joined) return <HomeLink menu={joined.menu} />;
  return (
    <Link href="/" className="flex items-center gap-2.5 rounded-md">
      <Mark />
      <span className="font-title font-semibold tracking-tight">Funnels</span>
    </Link>
  );
}

function PhoneTabs({ from, onMore }: { from: From; onMore: () => void }) {
  const joined = use(from);
  if (joined) return <JoinedTabs menu={joined.menu} onMore={onMore} />;
  return (
    <ul className="grid grid-cols-5">
      <Suspense fallback={MAIN.slice(0, 4).map((i) => <Tab key={i.href} item={i} on={false} />)}>
        <Tabs />
      </Suspense>
      <li>
        <button type="button" onClick={onMore} className="flex w-full flex-col items-center gap-1 px-1 pt-2 pb-2.5 text-[11px] text-muted-foreground">
          <Ellipsis className="size-5" aria-hidden /> More
        </button>
      </li>
    </ul>
  );
}

function MoreList({ from, close }: { from: From; close: () => void }) {
  const joined = use(from);
  if (joined) return <JoinedMore menu={joined.menu} close={close} />;
  return (
    <ul className="mx-auto grid w-full max-w-lg gap-1 px-4 pb-4">
      {[...MAIN.slice(4), ...EXTRAS, SETTINGS].map((i) => (
        <li key={i.href}>
          <Link href={i.href} onClick={close} className="flex h-11 items-center gap-3 rounded-md px-3 hover:bg-accent">
            <i.icon className="size-4 text-muted-foreground" aria-hidden /> {i.label}
          </Link>
        </li>
      ))}
    </ul>
  );
}

function Rows({ items, data }: { items: NavItem[]; data?: Promise<ShellData> }) {
  return (
    <div className="flex flex-col gap-0.5">
      {items.map((i) => (
        <Suspense key={i.href} fallback={<RowLink item={i} on={false} />}>
          <Row item={i}>
            {data && i.href === "/inbox" && (
              <Suspense>
                <Unread data={data} />
              </Suspense>
            )}
          </Row>
        </Suspense>
      ))}
    </div>
  );
}

function Row({ item, children }: { item: NavItem; children?: ReactNode }) {
  return (
    <RowLink item={item} on={isHere(usePathname(), item.href)}>
      {children}
    </RowLink>
  );
}

function RowLink({ item, on, children }: { item: NavItem; on: boolean; children?: ReactNode }) {
  return (
    <Link href={item.href} aria-current={on ? "page" : undefined} className={cn(ROW, on ? ROW_ON : ROW_OFF)}>
      <item.icon className="size-[18px]" aria-hidden />
      {item.label}
      {children}
    </Link>
  );
}

// The smaller pages, folded under one row. Open while they're on one of them.
function ExtrasRow() {
  const pathname = usePathname();
  const here = EXTRAS.some((i) => isHere(pathname, i.href));
  const [picked, setPicked] = useState<boolean | null>(null);
  const open = picked ?? here;
  return (
    <>
      <Fold here={here} open={open} onToggle={() => setPicked(!open)} />
      <div id="menu-extras" hidden={!open} className="ml-4 border-l pl-2">
        <Rows items={EXTRAS} />
      </div>
    </>
  );
}

function Fold({ here, open, onToggle }: { here: boolean; open: boolean; onToggle?: () => void }) {
  return (
    <button type="button" onClick={onToggle} aria-expanded={open} aria-controls="menu-extras" className={cn(ROW, "text-left", here && !open ? ROW_ON : ROW_OFF)}>
      <Layers className="size-[18px]" aria-hidden />
      Extras
      <ChevronRight className={cn("ml-auto size-4 transition-transform motion-reduce:transition-none", open && "rotate-90")} aria-hidden />
    </button>
  );
}

function AdminRow({ data, joined }: { data: Promise<ShellData>; joined?: boolean }) {
  if (!use(data).admin) return null;
  return joined ? <AdminLink /> : <Row item={ADMIN} />;
}

function Unread({ data }: { data: Promise<ShellData> }) {
  const n = use(data).unread;
  if (!n) return null;
  return (
    <span className="ml-auto rounded-full bg-foreground px-1.5 text-xs leading-5 font-semibold text-background tabular-nums">
      {n > 99 ? "99+" : n}
      <span className="sr-only"> new</span>
    </span>
  );
}

function Who({ data }: { data: Promise<ShellData> }) {
  const { name } = use(data);
  return (
    <>
      <span aria-hidden className="grid size-6 shrink-0 place-items-center rounded-full bg-secondary text-xs font-semibold">
        {name.trim().charAt(0).toUpperCase() || "?"}
      </span>
      <span className="min-w-0 flex-1 truncate text-sm">{name || "Your account"}</span>
    </>
  );
}

function Tabs() {
  const pathname = usePathname();
  return MAIN.slice(0, 4).map((i) => <Tab key={i.href} item={i} on={isHere(pathname, i.href)} />);
}

function Tab({ item, on }: { item: NavItem; on: boolean }) {
  return (
    <li>
      <Link href={item.href} aria-current={on ? "page" : undefined} className={cn("flex flex-col items-center gap-1 px-1 pt-2 pb-2.5 text-[11px]", on ? "font-semibold text-foreground" : "text-muted-foreground")}>
        <item.icon className="size-5" aria-hidden /> {item.label}
      </Link>
    </li>
  );
}

function Jump({ data, from, close }: { data: Promise<ShellData>; from: From; close: () => void }) {
  const { funnels, admin } = use(data);
  const joined = use(from);
  const router = useRouter();
  const go = (href: string) => {
    close();
    router.push(href);
  };
  return (
    <>
      <CommandGroup>
        <CommandItem value="New funnel" onSelect={() => go("/new")}>
          <Plus /> New funnel
        </CommandItem>
      </CommandGroup>
      {funnels.length > 0 && (
        <CommandGroup heading="Your funnels">
          {funnels.map((f) => (
            <CommandItem key={f.id} value={`${f.name} ${f.id}`} onSelect={() => go(`/edit/${f.id}`)}>
              <span className="truncate">{f.name}</span>
            </CommandItem>
          ))}
        </CommandGroup>
      )}
      {joined && <JoinedJump {...joined} go={go} />}
      <CommandGroup heading={joined ? "Funnels settings" : "Pages"}>
        {[...(joined ? [] : [...MAIN, ...EXTRAS]), SETTINGS, ...(admin ? [ADMIN] : [])].map((i) => (
          <CommandItem key={i.href} value={`${i.label} ${i.about}`} onSelect={() => go(i.href)}>
            <i.icon /> {i.label}
            <span className="ml-auto text-xs text-muted-foreground">{i.about}</span>
          </CommandItem>
        ))}
      </CommandGroup>
    </>
  );
}
