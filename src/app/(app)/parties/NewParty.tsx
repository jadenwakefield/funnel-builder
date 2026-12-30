"use client";

import { Plus } from "lucide-react";
import { useSyncExternalStore, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { newParty } from "./actions";

export function NewParty() {
  const [busy, start] = useTransition();
  return (
    <Button disabled={busy} onClick={() => start(() => newParty(Intl.DateTimeFormat().resolvedOptions().timeZone))} className="font-semibold">
      <Plus aria-hidden /> {busy ? "One moment…" : "Plan a listening party"}
    </Button>
  );
}

// A date on this person's own clock, which only the browser knows.
const never = () => () => {};
export function When({ at }: { at: string }) {
  const say = () => new Intl.DateTimeFormat("en-AU", { weekday: "short", day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit" }).format(new Date(at));
  return <span>{useSyncExternalStore(never, say, () => "")}</span>;
}
