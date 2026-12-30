// The frame every signed-in page uses (docs/DESIGN.md, "Pages"): one width,
// one title style, one way to group things. A page arrives with a short
// settle (none with reduced motion). The menu never moves.
//
// Type steps (Jaden, 24 Dec): title 26px, one lead line 18px at most, row
// titles 15px, what you read and type 14px, guidance 13px, status 12px.
// Weight and shade carry the order, not size.

import Link from "next/link";
import { ChevronDown, ChevronLeft, ChevronRight } from "lucide-react";
import { cn } from "@/lib/utils";

export function Page({ children, className, ...rest }: React.ComponentProps<"div">) {
  return (
    <div className={cn("page-in space-y-8", className)} {...rest}>
      {children}
    </div>
  );
}

export function BackLink({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <Link href={href} className="-ml-1 inline-flex items-center gap-1 rounded-md text-sm text-muted-foreground transition-colors hover:text-foreground">
      <ChevronLeft className="size-4" aria-hidden /> {children}
    </Link>
  );
}

export function PageHeader({
  title,
  description,
  back,
  actions,
  children,
}: {
  title: React.ReactNode;
  description?: React.ReactNode;
  back?: { href: string; label: string };
  actions?: React.ReactNode;
  children?: React.ReactNode;
}) {
  return (
    <header className="space-y-3">
      {back && <BackLink href={back.href}>{back.label}</BackLink>}
      <div className="flex flex-wrap items-end justify-between gap-x-10 gap-y-4 xl:flex-nowrap">
        <div className="min-w-0 space-y-1">
          <h1 className="font-title text-[1.625rem] leading-tight font-semibold tracking-tight text-balance">{title}</h1>
          {description && <p className="max-w-2xl text-sm text-pretty text-muted-foreground">{description}</p>}
        </div>
        {actions && <div className="flex flex-wrap items-center gap-2 xl:shrink-0 xl:flex-nowrap">{actions}</div>}
      </div>
      {children}
    </header>
  );
}

// The sheet a page's work sits on. One a page where it can be; the rows inside
// are divided by lines that run its full width, never by more boxes.
export function Panel({ children, className, ...rest }: React.ComponentProps<"div">) {
  return (
    <div className={cn("rounded-2xl bg-card px-5 py-1 ring-1 ring-foreground/[0.08] md:px-8", className)} data-panel {...rest}>
      {children}
    </div>
  );
}

// A titled part of a page; with `panel`, what's in it sits on a sheet.
export function Section({
  title,
  description,
  aside,
  id,
  panel,
  children,
  className,
  ...rest
}: { title: React.ReactNode; description?: React.ReactNode; aside?: React.ReactNode; id: string; panel?: boolean } & Omit<React.ComponentProps<"section">, "title" | "id">) {
  return (
    <section aria-labelledby={`${id}-h`} className={cn("space-y-4", className)} {...rest}>
      <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-2">
        <div className="space-y-0.5">
          <h2 id={`${id}-h`} className="text-[0.9375rem] leading-6 font-semibold tracking-tight">
            {title}
          </h2>
          {description && <p className="max-w-2xl text-[0.8125rem] leading-5 text-pretty text-muted-foreground">{description}</p>}
        </div>
        {aside}
      </div>
      {panel ? <Panel>{children}</Panel> : children}
    </section>
  );
}

// The parts of one page that are their own addresses (a release's Plan,
// Details, Results and Debrief). Loaded ahead, so switching is instant.
export function PageTabs({ label, tabs, className }: { label: string; tabs: { href: string; label: string; current: boolean; flag?: string }[]; className?: string }) {
  return (
    <nav aria-label={label} className={cn("flex gap-6 overflow-x-auto border-b [scrollbar-width:none]", className)}>
      {tabs.map((t) => (
        <Link
          key={t.href}
          href={t.href}
          prefetch
          scroll={false}
          aria-current={t.current ? "page" : undefined}
          className={cn(
            "relative -mb-px flex shrink-0 items-center gap-2 rounded-t-md py-2.5 text-sm font-medium transition-colors after:absolute after:inset-x-0 after:bottom-0 after:h-0.5 after:rounded-full after:transition-colors",
            t.current ? "text-foreground after:bg-foreground" : "text-muted-foreground hover:text-foreground hover:after:bg-foreground/25",
          )}
        >
          {t.label}
          {t.flag && (
            <span className="size-1.5 rounded-full bg-warn" title={t.flag}>
              <span className="sr-only">({t.flag})</span>
            </span>
          )}
        </Link>
      ))}
    </nav>
  );
}

// The one layout rule: the left side says what this is, the right side is
// where you read, write or tick (the week's rows use the same two columns).
export const TWO_COLS = "grid gap-x-12 gap-y-4 md:grid-cols-[13rem_minmax(0,1fr)] xl:grid-cols-[17rem_minmax(0,1fr)]";

export function FieldGroup({
  title,
  description,
  id,
  children,
  className,
  ...rest
}: { title: React.ReactNode; description?: React.ReactNode; id: string } & Omit<React.ComponentProps<"section">, "title" | "id">) {
  return (
    <section id={id} aria-labelledby={`${id}-h`} className={cn("border-t py-7 first:border-t-0", TWO_COLS, className)} {...rest}>
      {/* Stays in view beside a long answer. */}
      <div className="space-y-1 md:sticky md:top-8 md:self-start">
        <h2 id={`${id}-h`} className="text-[0.9375rem] leading-6 font-semibold tracking-tight">
          {title}
        </h2>
        {description && <p className="text-[0.8125rem] leading-5 text-pretty text-muted-foreground">{description}</p>}
      </div>
      <div className="min-w-0">{children}</div>
    </section>
  );
}

// The same, folded away until it's wanted, saying how much is in it.
export function FoldGroup({
  title,
  description,
  note,
  open = false,
  children,
  className,
  ...rest
}: { title: React.ReactNode; description?: React.ReactNode; note?: React.ReactNode; open?: boolean } & Omit<React.ComponentProps<"details">, "title">) {
  return (
    <details open={open} className={cn("fold group/fold border-t first:border-t-0", className)} {...rest}>
      <summary className="flex cursor-pointer list-none items-center gap-4 rounded-md py-4 [&::-webkit-details-marker]:hidden">
        <h2 className="text-[0.9375rem] leading-6 font-semibold tracking-tight">{title}</h2>
        {note && <span className="ml-auto text-[0.8125rem] text-muted-foreground tabular-nums">{note}</span>}
        <ChevronDown className={cn("size-4 shrink-0 text-muted-foreground transition-transform duration-200 group-open/fold:rotate-180", !note && "ml-auto")} aria-hidden />
      </summary>
      <div className={cn("pt-1 pb-7", TWO_COLS)}>
        <p className="text-[0.8125rem] leading-5 text-pretty text-muted-foreground">{description}</p>
        <div className="min-w-0">{children}</div>
      </div>
    </details>
  );
}

// A place to go next: the whole row is the link.
export function RowLink({ href, title, description, note, icon, ...rest }: { href: string; title: React.ReactNode; description?: React.ReactNode; note?: React.ReactNode; icon?: React.ReactNode } & Omit<React.ComponentProps<"li">, "title">) {
  return (
    <li className="group relative flex items-center gap-4 border-t py-3.5 first:border-t-0 before:pointer-events-none before:absolute before:-inset-x-3 before:inset-y-1 before:rounded-lg before:bg-foreground/[0.045] before:opacity-0 before:transition-opacity hover:before:opacity-100" {...rest}>
      {icon && <span className="shrink-0 text-muted-foreground [&_svg]:size-4">{icon}</span>}
      <span className="min-w-0 flex-1">
        <Link href={href} className="rounded-md text-sm leading-6 font-medium after:absolute after:inset-0">
          {title}
        </Link>
        {description && <span className="block text-[0.8125rem] leading-5 text-pretty text-muted-foreground">{description}</span>}
      </span>
      {note && <span className="shrink-0 text-[0.8125rem] text-muted-foreground tabular-nums">{note}</span>}
      <ChevronRight className="size-4 shrink-0 text-muted-foreground transition-transform duration-200 group-hover:translate-x-0.5 group-hover:text-foreground" aria-hidden />
    </li>
  );
}

// How something is going, in a word: Live, Draft, Paused. Colour only when it
// means something.
export function Status({ tone = "quiet", children }: { tone?: "quiet" | "ok" | "warn" | "bad"; children: React.ReactNode }) {
  const dot = { quiet: "bg-muted-foreground/60", ok: "bg-ok", warn: "bg-warn", bad: "bg-destructive" }[tone];
  return (
    <span className="inline-flex shrink-0 items-center gap-1.5 text-xs text-muted-foreground">
      <span className={cn("size-1.5 rounded-full", dot)} aria-hidden />
      {children}
    </span>
  );
}

// Something the artist should read before the rest of the page.
export function Notice({ tone = "quiet", children, className, ...rest }: { tone?: "quiet" | "ok" | "warn" | "bad" } & React.ComponentProps<"div">) {
  const look = {
    quiet: "bg-secondary",
    ok: "bg-ok/10 ring-1 ring-ok/25",
    warn: "bg-warn/10 ring-1 ring-warn/30",
    bad: "bg-destructive/10 ring-1 ring-destructive/35",
  }[tone];
  return (
    <div className={cn("rounded-lg px-4 py-3 text-sm leading-6 text-pretty", look, className)} {...rest}>
      {children}
    </div>
  );
}
