import { Users } from "lucide-react";
import type { Metadata } from "next";
import { Suspense } from "react";
import { Page, PageHeader } from "@/components/shell/page";
import { EmptyState, LoadingState } from "@/components/shell/states";
import { myRoom } from "@/lib/room/mine";
import { people } from "@/lib/room/run";
import { People } from "../People";
import { Tabs } from "../Tabs";

export const metadata: Metadata = { title: "Side Stage people" };

export default function PeoplePage() {
  return (
    <Page>
      <PageHeader title="People" description="Everyone who has come in. Only you see their emails.">
        <Tabs here="people" />
      </PageHeader>
      <Suspense fallback={<LoadingState label="Loading your people" />}>
        <List />
      </Suspense>
    </Page>
  );
}

async function List() {
  const all = await people((await myRoom()).artist);
  return all.length ? <People people={all} /> : <EmptyState icon={Users} title="Nobody's come in yet" body="Press Invite your fans in the room. It writes the email for you." />;
}
