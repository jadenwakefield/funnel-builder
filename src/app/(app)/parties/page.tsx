import { Headphones } from "lucide-react";
import { Page, PageHeader, Panel, RowLink, Status } from "@/components/shell/page";
import { EmptyState, LoadingState } from "@/components/shell/states";
import { io } from "next/cache";
import type { Metadata } from "next";
import { Suspense } from "react";
import { stage } from "@/lib/events/event";
import { myParties } from "@/lib/events/store";
import { NewParty, When } from "./NewParty";

export const metadata: Metadata = { title: "Listening parties" };

export default function PartiesPage() {
  return (
    <Page>
      <PageHeader title="Listening parties" description="Play your music live with your fans there. You stream it on your own YouTube or Zoom." actions={<NewParty />} />
      <Suspense fallback={<LoadingState label="Loading your parties" />}>
        <List />
      </Suspense>
    </Page>
  );
}

async function List() {
  const [parties, now] = await Promise.all([myParties(), clock()]);
  if (!parties.length) return <EmptyState icon={Headphones} title="Play it to your fans first" body="We save people's spots, remind them the day before and an hour before, and send the replay to anyone who missed it." />;
  return (
    <Panel>
      <ul>
        {parties.map((p) => (
          <RowLink
            key={p.id}
            href={`/parties/${p.id}`}
            title={p.title.trim() || "New listening party"}
            description={p.starts_at ? <When at={p.starts_at} /> : "No date yet"}
            note={
              <span className="flex items-center gap-5">
                <span className="max-sm:hidden">{p.saved.toLocaleString("en-AU")} saved a spot</span>
                <Status tone={!p.closed && p.starts_at && stage(p, now) !== "over" ? "ok" : "quiet"}>{p.closed ? "Called off" : !p.starts_at ? "Draft" : { soon: "Coming up", on: "On now", over: "Finished" }[stage(p, now)]}</Status>
              </span>
            }
          />
        ))}
      </ul>
    </Panel>
  );
}

// Read once per visit, along with the list.
const clock = async () => {
  await io();
  return Date.now();
};
