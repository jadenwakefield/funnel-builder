"use client";

import { useSyncExternalStore, useTransition } from "react";
import { newParty } from "./actions";

export function NewParty() {
  const [busy, start] = useTransition();
  return (
    <button type="button" disabled={busy} onClick={() => start(() => newParty(Intl.DateTimeFormat().resolvedOptions().timeZone))} className="mt-3 rounded-lg bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-50">
      {busy ? "One moment…" : "Plan a listening party"}
    </button>
  );
}

// A date on this person's own clock, which only the browser knows.
const never = () => () => {};
export function When({ at }: { at: string }) {
  const say = () => new Intl.DateTimeFormat("en-AU", { weekday: "short", day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit" }).format(new Date(at));
  return <span>{useSyncExternalStore(never, say, () => "")}</span>;
}
