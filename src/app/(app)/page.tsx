import { Plus } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { Page, PageHeader } from "@/components/shell/page";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { loadAnalytics, type FunnelAnalytics } from "@/lib/analytics/store";
import { lastUsed, listMyPages, myRoot } from "@/lib/funnels";
import { mySender } from "@/lib/mail/store";
import { funnelUrl } from "@/lib/site";
import { FunnelCard } from "./FunnelCard";
import { FirstFunnel } from "./FirstFunnel";

export const metadata: Metadata = { title: "Your funnels" };

export default function Home() {
  return (
    <Page>
      <PageHeader
        title="Your funnels"
        description="The pages you send fans to, and what happens after they arrive."
        actions={
          <Button asChild className="font-semibold">
            <Link href="/new">
              <Plus aria-hidden /> New funnel
            </Link>
          </Button>
        }
      />
      <Suspense fallback={<Loading />}>
        <Funnels />
      </Suspense>
    </Page>
  );
}

async function Funnels() {
  const [funnels, root, { sender }] = await Promise.all([listMyPages(), myRoot(), mySender()]);
  // Setting up comes first, and can't be skipped (src/app/setup/page.tsx).
  if (!sender) redirect("/setup");
  if (funnels.length === 0) {
    const last = await lastUsed();
    return <FirstFunnel last={{ ...last, artist: last.artist || sender.from_name }} />;
  }
  // The cards don't wait for the numbers.
  const stats = loadAnalytics("30d").catch(() => null);
  return (
    <ul className="grid gap-5 lg:grid-cols-2">
      {funnels.map((f) => (
        <FunnelCard key={f.id} funnel={f.funnel} link={f.publishedAt ? funnelUrl(root, f.slug) : null}>
          {f.publishedAt && (
            <Suspense>
              <Numbers id={f.id} stats={stats} />
            </Suspense>
          )}
        </FunnelCard>
      ))}
    </ul>
  );
}

const count = (n: number, one: string, many: string) => `${n.toLocaleString("en-AU")} ${n === 1 ? one : many}`;

async function Numbers({ id, stats }: { id: string; stats: Promise<FunnelAnalytics[] | null> }) {
  const all = await stats;
  if (!all) return null;
  const n = all.find((s) => s.funnel.id === id)?.numbers;
  if (!n?.visitors && !n?.signups) return <span className="text-xs text-muted-foreground">No visitors in the last 30 days</span>;
  return (
    <span className="text-xs text-muted-foreground tabular-nums" title="In the last 30 days">
      {count(n.visitors, "visitor", "visitors")}, <span className="font-medium text-foreground">{count(n.signups, "new fan", "new fans")}</span> in 30 days
    </span>
  );
}

function Loading() {
  return (
    <div role="status" className="late-in grid gap-5 lg:grid-cols-2">
      <span className="sr-only">Loading your funnels…</span>
      {[0, 1].map((i) => (
        <Skeleton key={i} className="h-80 rounded-2xl" />
      ))}
    </div>
  );
}
