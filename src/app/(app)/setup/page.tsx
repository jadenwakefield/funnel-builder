import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { Page, PageHeader } from "@/components/shell/page";
import { Skeleton } from "@/components/ui/skeleton";
import { lastUsed, myAddress } from "@/lib/funnels";
import { inboxDomain } from "@/lib/mail/run";
import { mySender } from "@/lib/mail/store";
import { pageRoot, withoutHttp } from "@/lib/site";
import { SetupForm } from "./SetupForm";

export const metadata: Metadata = { title: "Set up your pages" };

// The first thing a new artist sees, and they can't skip it: the home page and
// New funnel send them here until it's done. Without a sender, fans who join get
// no welcome email.
export default function SetupPage() {
  return (
    <Page>
      <PageHeader title="Set up your pages" description="Do this once. You can change all of it later in Settings." />
      <div className="max-w-md">
        <Suspense fallback={<Loading />}>
          <Body />
        </Suspense>
      </div>
    </Page>
  );
}

async function Body() {
  const [{ sender, loginEmail }, last, address] = await Promise.all([mySender(), lastUsed(), myAddress()]);
  if (sender) redirect("/"); // done: changes are made in Settings
  const { handle } = address;
  // "artist-1a2b3c" is only a stand-in, until they have a name.
  const picked = handle && !/^artist-[0-9a-f]{6}$/.test(handle) ? handle : "";
  const before = address.site || !handle ? null : withoutHttp(pageRoot({ ...address, host: null })).slice(0, -handle.length);
  return <SetupForm start={{ name: last.artist, replyTo: loginEmail, handle: picked }} before={before} askReply={!inboxDomain()} />;
}

function Loading() {
  return (
    <div role="status" className="late-in space-y-6">
      <span className="sr-only">Loading…</span>
      {[0, 1, 2].map((i) => (
        <Skeleton key={i} className="h-16 rounded-md" />
      ))}
    </div>
  );
}
