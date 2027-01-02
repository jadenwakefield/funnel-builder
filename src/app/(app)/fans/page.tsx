import { Download, Heart, Upload } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { Page, PageHeader } from "@/components/shell/page";
import { EmptyState, ErrorState, LoadingState } from "@/components/shell/states";
import { Button } from "@/components/ui/button";
import { listMyFans } from "@/lib/fans";
import { AddFan } from "./AddFan";
import { FanList } from "./FanList";

export const metadata: Metadata = { title: "Email list" };

export default function FansPage() {
  return (
    <Page>
      <PageHeader
        title="Email list"
        description="Everyone who gave you their email. The list is yours to keep."
        actions={
          <>
            <Button asChild variant="ghost">
              <a href="/api/fans">
                <Download aria-hidden /> Download
              </a>
            </Button>
            <Button asChild variant="outline">
              <Link href="/fans/upload">
                <Upload aria-hidden /> Upload a list
              </Link>
            </Button>
            <AddFan />
          </>
        }
      />
      <Suspense fallback={<LoadingState label="Loading your fans" />}>
        <FanTable />
      </Suspense>
    </Page>
  );
}

// With the time it was read, so "3 days ago" is the same on the server and in the browser.
const load = async () => ({ fans: await listMyFans(), now: Date.now() });

async function FanTable() {
  const { fans, now } = await load().catch(() => ({ fans: null, now: 0 }));
  if (!fans) return <ErrorState title="Your fans didn't load" body="They're safe. Refresh to try again." />;
  if (fans.length === 0) return <EmptyState icon={Heart} title="Your first fan shows up here" body="When someone joins from one of your live funnels, they land on this list. Already have a list somewhere else? Upload it." />;
  // The consent text is for the spreadsheet. Leaving it out keeps this page light.
  return <FanList fans={fans.map((f) => ({ ...f, consent: undefined }))} now={now} />;
}
