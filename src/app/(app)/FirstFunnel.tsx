"use client";

// Nobody's first look should be an empty list: three finished funnels to start
// from, and the way to the rest.

import Link from "next/link";
import { STARTERS } from "@/editor/starters";
import type { Theme } from "@/lib/types";
import { StarterCard } from "./new/StarterCard";

const FIRST = ["video", "song", "links"] as const;

export function FirstFunnel({ last }: { last: { artist: string; photo: string; look: Partial<Theme> | null } }) {
  return (
    <section aria-labelledby="first-h" className="space-y-5">
      <div className="space-y-1">
        <h2 id="first-h" className="text-lg font-semibold tracking-tight">
          Start with one that&apos;s already made
        </h2>
        <p className="max-w-2xl text-sm text-muted-foreground">Pick one, add your song and photo, and it&apos;s ready to share. You can change every word later.</p>
      </div>
      <ul className="grid gap-5 sm:grid-cols-2 xl:grid-cols-3">
        {FIRST.map((kind) => (
          <li key={kind}>
            <StarterCard starter={STARTERS.find((s) => s.kind === kind)!} last={last} href={`/new?start=${kind}`} />
          </li>
        ))}
      </ul>
      <Link href="/new" className="inline-block text-sm font-medium underline decoration-foreground/30 underline-offset-4 hover:decoration-foreground">
        See all the templates
      </Link>
    </section>
  );
}
