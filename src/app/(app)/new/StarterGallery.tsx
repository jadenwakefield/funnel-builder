import { ChevronRight } from "lucide-react";
import Link from "next/link";
import { Page, PageHeader, Section } from "@/components/shell/page";
import { STARTERS, type StarterKind } from "@/editor/starters";
import { StarterCard, type Last } from "./StarterCard";

// Grouped by what the artist wants to happen, not by what's in them.
const GROUPS: { id: string; title: string; kinds: StarterKind[] }[] = [
  { id: "music", title: "Get your music heard", kinds: ["video", "song", "feedback", "soon", "party"] },
  { id: "fans", title: "Find your fans and keep them", kinds: ["circle", "links", "list", "backstage", "tour"] },
  { id: "sell", title: "Sell to them", kinds: ["merch", "customsong", "privateshow"] },
];

export function StarterGallery({ last }: { last: Last }) {
  return (
    <Page className="space-y-10">
      <PageHeader back={{ href: "/", label: "Your funnels" }} title="What do you want fans to do?" description="Pick the closest one. It comes finished, and you can change anything after." />
      {GROUPS.map((g) => (
        <Section key={g.id} id={g.id} title={g.title}>
          <ul className="grid gap-5 sm:grid-cols-2 xl:grid-cols-3">
            {g.kinds.map((kind) => (
              <li key={kind}>
                <StarterCard starter={STARTERS.find((s) => s.kind === kind)!} last={last} href={`/new?start=${kind}`} />
              </li>
            ))}
          </ul>
        </Section>
      ))}
      <Link href="/new?start=blank" className="group flex items-center gap-4 rounded-2xl border border-dashed px-5 py-4 transition-colors hover:border-foreground/40">
        <span className="flex-1">
          <span className="block text-[0.9375rem] font-semibold">Blank page</span>
          <span className="block text-[0.8125rem] text-muted-foreground">Start from nothing and add your own blocks.</span>
        </span>
        <ChevronRight className="size-4 text-muted-foreground transition-transform group-hover:translate-x-0.5" aria-hidden />
      </Link>
    </Page>
  );
}
