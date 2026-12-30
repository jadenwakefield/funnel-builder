"use client";

import Link from "next/link";
import { useMemo } from "react";
import { Pages } from "@/editor/Pages";
import type { Starter } from "@/editor/starters";
import type { Theme } from "@/lib/types";
import { DraftsContext } from "@/runtime/fanApi";
import { useStarter } from "./useStarter";

export type Last = { artist: string; photo: string; look: Partial<Theme> | null };

// A template, shown as the real pages it makes, already in the artist's name,
// photo and colours.
export function StarterCard({ starter, last, href }: { starter: Starter; last: Last; href: string }) {
  const details = useMemo(() => ({ artist: last.artist, photo: last.photo }), [last.artist, last.photo]);
  const { funnel, drafts } = useStarter(starter.kind, details, last.look ?? undefined);
  const pages = funnel.steps.length;
  return (
    <article className="group relative flex h-full flex-col overflow-hidden rounded-2xl bg-card ring-1 ring-foreground/[0.08] transition-shadow duration-300 focus-within:ring-foreground/25 hover:ring-foreground/20">
      <DraftsContext.Provider value={drafts}>
        <Pages funnel={funnel} width={pages > 1 ? 124 : 150} most={2} className="h-64" />
      </DraftsContext.Provider>
      <div className="flex-1 border-t px-5 pt-4 pb-5">
        <h3 className="text-[0.9375rem] leading-6 font-semibold tracking-tight">
          <Link href={href} className="outline-none after:absolute after:inset-0 after:rounded-2xl focus-visible:after:ring-2 focus-visible:after:ring-ring">
            {starter.name}
          </Link>
        </h3>
        <p className="mt-0.5 text-[0.8125rem] leading-5 text-pretty text-muted-foreground">{starter.about}</p>
      </div>
    </article>
  );
}
