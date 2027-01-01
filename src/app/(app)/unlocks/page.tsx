import { LockOpen, Plus } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { Page, PageHeader, Panel, RowLink, Status } from "@/components/shell/page";
import { EmptyState, LoadingState } from "@/components/shell/states";
import { Button } from "@/components/ui/button";
import { listMyPages } from "@/lib/unlocks/store";

export const metadata: Metadata = { title: "Unlock pages" };

export default function UnlocksPage() {
  return (
    <Page>
      <PageHeader
        title="Unlock pages"
        description="Fans listen to your song, then enter their email. Add a free gift or something to buy whenever you're ready."
        actions={
          <Button asChild className="font-semibold">
            <Link href="/unlocks/new">
              <Plus aria-hidden /> New unlock page
            </Link>
          </Button>
        }
      />
      <Suspense fallback={<LoadingState label="Loading your pages" />}>
        <List />
      </Suspense>
    </Page>
  );
}

async function List() {
  const pages = await listMyPages();
  if (!pages.length) return <EmptyState icon={LockOpen} title="No unlock pages yet" body="All you need is a short piece of one song." />;
  return (
    <Panel>
      <ul>
        {pages.map((p) => (
          <RowLink
            key={p.id}
            href={`/unlocks/${p.id}`}
            title={p.songTitle}
            description={`/unlock/${p.slug}`}
            note={
              <span className="flex items-center gap-5">
                {p.fans} {p.fans === 1 ? "fan" : "fans"}
                <Status tone={p.live ? "ok" : "quiet"}>{p.live ? "Live" : "Draft"}</Status>
              </span>
            }
          />
        ))}
      </ul>
    </Panel>
  );
}
