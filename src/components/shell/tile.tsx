// A tile (docs/DESIGN.md, "Tiles", 2 Jan): one fact or one job on a card that
// catches a little light along its top edge. Dashboards, galleries and boards
// are made of these; a page you work down from top to bottom still uses one
// Panel. Inside a tile: a small label, then the thing itself, big enough to
// read across a room. Never a tile inside a tile.

import { cn } from "@/lib/utils";

export function Tile({ as: As = "section", className, lift, ...rest }: React.HTMLAttributes<HTMLElement> & { as?: "section" | "div" | "li" | "article"; lift?: boolean }) {
  return <As className={cn("tile relative isolate flex min-w-0 flex-col overflow-hidden p-6", lift && "tile-lift", className)} {...rest} />;
}

export function TileLabel({ children, aside, className }: { children: React.ReactNode; aside?: React.ReactNode; className?: string }) {
  return (
    <div className={cn("flex items-center justify-between gap-3", className)}>
      <h2 className="text-[0.8125rem] leading-5 font-medium text-muted-foreground">{children}</h2>
      {aside}
    </div>
  );
}

// Progress in steps (weeks, tasks, seats): gold for what's done.
export function Steps({ done, total, now, label, className }: { done: number; total: number; now?: number; label: string; className?: string }) {
  if (total <= 0) return null;
  const few = total <= 24;
  return (
    <div role="img" aria-label={label} className={cn("flex h-1.5 w-full", few ? "gap-1" : "overflow-hidden rounded-full bg-foreground/10", className)}>
      {few ? (
        Array.from({ length: total }, (_, i) => <span key={i} className={cn("h-full flex-1 rounded-full", i < done ? "bg-gold" : i === now ? "bg-gold/40" : "bg-foreground/10")} />)
      ) : (
        <span className="h-full rounded-full bg-gold transition-[width] duration-700" style={{ width: `${(Math.min(done, total) / total) * 100}%` }} />
      )}
    </div>
  );
}
