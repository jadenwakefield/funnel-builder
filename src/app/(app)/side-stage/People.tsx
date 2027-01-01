"use client";

import { useRouter } from "next/navigation";
import { useState, useSyncExternalStore } from "react";
import { toast } from "sonner";
import { Panel, Status } from "@/components/shell/page";
import { Button } from "@/components/ui/button";
import { cityById, countryName } from "@/lib/room/cities";
import { ago, count, type Person } from "@/lib/room/room";
import { call } from "@/room/api";

const opened = Date.now();
const never = () => () => {};

export function People({ people }: { people: Person[] }) {
  const router = useRouter();
  const [sure, setSure] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const now = useSyncExternalStore(never, () => opened, () => 0);
  const put = async (p: Person, out: boolean) => {
    setBusy(true);
    const a = await call({ as: "artist" }, "putOut", { who: p.id, out });
    setBusy(false);
    setSure(null);
    if (!a.ok) return toast.error(a.error);
    toast.success(out ? `${p.name} is out` : `${p.name} can come back in`);
    router.refresh();
  };
  return (
    <Panel>
      <ul>
        {people.map((p) => {
          const city = cityById(p.town);
          return (
            <li key={p.id} data-person={p.id} className="flex flex-wrap items-center gap-x-5 gap-y-2 border-t py-3.5 first:border-t-0">
              <div className="min-w-0 flex-1 basis-56">
                <p className="truncate text-sm leading-6 font-medium">{p.name}</p>
                <p className="truncate text-[0.8125rem] leading-5 text-muted-foreground">{p.email}</p>
              </div>
              <span className="w-40 truncate text-[0.8125rem] text-muted-foreground max-md:hidden">{city ? `${city.name}, ${countryName(city.country)}` : ""}</span>
              <span className="w-28 text-[0.8125rem] text-muted-foreground tabular-nums max-md:hidden">{p.wrote ? count(p.wrote, "message") : ""}</span>
              <span className="w-28">{p.removed ? <Status tone="bad">Removed</Status> : p.left ? <Status>Left your list</Status> : <Status tone={now && now - Date.parse(p.seen) < 60_000 ? "ok" : "quiet"}>{now ? (now - Date.parse(p.seen) < 60_000 ? "Here now" : ago(p.seen, now)) : ""}</Status>}</span>
              {p.removed ? (
                <Button size="sm" variant="ghost" disabled={busy} onClick={() => void put(p, false)}>
                  Let them back in
                </Button>
              ) : sure === p.id ? (
                <span className="flex items-center gap-1">
                  <Button size="sm" variant="destructive" autoFocus disabled={busy} onClick={() => void put(p, true)}>
                    Yes, remove
                  </Button>
                  <Button size="sm" variant="ghost" onClick={() => setSure(null)}>
                    No
                  </Button>
                </span>
              ) : (
                <Button size="sm" variant="ghost" onClick={() => setSure(p.id)} aria-label={`Remove ${p.name}`}>
                  Remove
                </Button>
              )}
              {sure === p.id && <p role="status" className="basis-full text-[0.8125rem] text-muted-foreground">Everything they wrote goes too. They stay on your email list, and can&apos;t come back in unless you let them.</p>}
            </li>
          );
        })}
      </ul>
    </Panel>
  );
}
