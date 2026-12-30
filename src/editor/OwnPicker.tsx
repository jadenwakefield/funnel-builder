"use client";

import { createContext, useCallback, useContext, useEffect, useState } from "react";
import type { Own } from "@/lib/checks";
import { myOwn } from "./own";

// Picks one of the artist's surveys or listening parties for a block. The list
// is loaded once for the whole editor, and again when they come back to this
// tab, because they often make one in another tab.

export const OwnContext = createContext<Own | null>(null);

export function useOwnList(): [Own | null, () => Promise<void>] {
  const [own, setOwn] = useState<Own | null>(null);
  const again = useCallback(() => myOwn().then(setOwn, () => {}), []);
  useEffect(() => {
    let here = true;
    const load = () => {
      if (document.visibilityState === "visible") myOwn().then((o) => here && setOwn(o), () => {});
    };
    load();
    document.addEventListener("visibilitychange", load);
    return () => {
      here = false;
      document.removeEventListener("visibilitychange", load);
    };
  }, []);
  return [own, again];
}

const WORDS = {
  survey: { pick: "Pick a survey…", none: "You haven't made a survey yet.", make: "Make one", edit: "Change its questions", at: "/surveys" },
  party: { pick: "Pick a party…", none: "You haven't made a listening party yet.", make: "Make one", edit: "Change it", at: "/parties" },
};

export function OwnPicker({ what, value, onChange, className }: { what: "survey" | "party"; value: string; onChange: (id: string) => void; className: string }) {
  const own = useContext(OwnContext);
  const w = WORDS[what];
  const list = own?.[what === "survey" ? "surveys" : "parties"];
  const here = list?.find((x) => x.id === value);
  const link = "font-semibold underline decoration-foreground/30 underline-offset-4 hover:decoration-foreground";
  return (
    <span className="block space-y-1.5">
      <select value={value} onChange={(e) => onChange(e.target.value)} className={className}>
        <option value="">{list ? w.pick : "Loading…"}</option>
        {value && !here && <option value={value}>{list ? "One you've deleted" : "Loading…"}</option>}
        {list?.filter((x) => !x.closed || x.id === value).map((x) => (
          <option key={x.id} value={x.id}>
            {x.name}
          </option>
        ))}
      </select>
      <span className="block text-xs">
        {here ? (
          <a href={`${w.at}/${here.id}`} target="_blank" rel="noopener" className={link}>
            {w.edit}
          </a>
        ) : (
          list && (
            <>
              {list.length === 0 && <span className="text-muted-foreground">{w.none} </span>}
              <a href={w.at} target="_blank" rel="noopener" className={link}>
                {w.make}
              </a>
            </>
          )
        )}
      </span>
    </span>
  );
}
