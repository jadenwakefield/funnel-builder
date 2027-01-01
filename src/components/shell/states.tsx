// Empty, loading and error state patterns for the new UI (docs/DESIGN.md).
// Every list or page uses these, so the three states look the same everywhere.

import { CircleExclamationPoint, Inbox } from "lucide-react";
import { cn } from "@/lib/utils";
import { Skeleton } from "@/components/ui/skeleton";

// Nothing here yet: say what goes here and the one way to start.
export function EmptyState({
  title,
  body,
  action,
  icon: Icon = Inbox,
  className,
}: {
  title: string;
  body?: string;
  action?: React.ReactNode;
  icon?: React.ComponentType<{ className?: string }>;
  className?: string;
}) {
  return (
    <div className={cn("flex flex-col items-center gap-5 rounded-2xl bg-card px-6 py-16 ring-1 ring-foreground/[0.08] text-center", className)}>
      <Icon className="size-6 text-muted-foreground" aria-hidden />
      <div className="space-y-1.5">
        <p className="text-lg leading-snug font-semibold tracking-tight text-balance">{title}</p>
        {body && <p className="mx-auto max-w-md text-sm text-pretty text-muted-foreground">{body}</p>}
      </div>
      {action}
    </div>
  );
}

// Still loading: the shape of what's coming (a title, then rows), announced to
// screen readers. It waits a beat before it shows, so a quick page never flashes.
export function LoadingState({ rows = 4, label = "Loading", className }: { rows?: number; label?: string; className?: string }) {
  return (
    <div role="status" aria-live="polite" className={cn("late-in space-y-8", className)}>
      <span className="sr-only">{label}…</span>
      <div className="space-y-3">
        <Skeleton className="h-7 w-56 max-w-full rounded-lg" />
        <Skeleton className="h-4 w-96 max-w-full rounded-md" />
      </div>
      <div>
        {Array.from({ length: rows }, (_, i) => (
          <div key={i} className="flex items-center gap-5 border-t py-4">
            <Skeleton className="size-9 rounded-lg" />
            <div className="flex-1 space-y-2.5">
              <Skeleton className="h-4 w-2/5 rounded-md" />
              <Skeleton className="h-3.5 w-3/5 rounded-md" />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

// Something went wrong: say so plainly and offer a way out. Never shows
// error details (they can hold private data); those go to the server log.
export function ErrorState({
  title = "That didn't load.",
  body = "Try again.",
  action,
  className,
}: {
  title?: string;
  body?: string;
  action?: React.ReactNode;
  className?: string;
}) {
  return (
    <div role="alert" className={cn("flex flex-col items-center gap-5 rounded-2xl bg-card px-6 py-16 ring-1 ring-foreground/[0.08] text-center", className)}>
      <CircleExclamationPoint className="size-6 text-destructive" aria-hidden />
      <div className="space-y-1.5">
        <p className="text-lg leading-snug font-semibold tracking-tight text-balance">{title}</p>
        <p className="mx-auto max-w-md text-sm text-pretty text-muted-foreground">{body}</p>
      </div>
      {action}
    </div>
  );
}
