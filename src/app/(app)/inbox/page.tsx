import { MessageCircle } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { Page, PageHeader, Panel, RowLink } from "@/components/shell/page";
import { EmptyState, LoadingState } from "@/components/shell/states";
import { Button } from "@/components/ui/button";
import { myThreads } from "@/lib/mail/inboxStore";
import { mySender } from "@/lib/mail/store";
import { ago } from "./when";

export const metadata: Metadata = { title: "Inbox" };

// What fans write back (docs/INBOX.md).

export default function InboxPage({ searchParams }: PageProps<"/inbox">) {
  return (
    <Page>
      <PageHeader title="Inbox" description="What fans write back when you email them." />
      <Suspense fallback={<LoadingState label="Loading your inbox" />}>
        <Body searchParams={searchParams} />
      </Suspense>
    </Page>
  );
}

async function Body({ searchParams }: { searchParams: PageProps<"/inbox">["searchParams"] }) {
  const { before } = await searchParams;
  const [{ threads, older }, { sender }] = await Promise.all([myThreads(typeof before === "string" ? before : undefined), mySender()]);
  if (!threads.length && !before) return <Empty address={sender?.seen ?? null} started={!!sender} />;
  return (
    <div className="space-y-4">
      {threads.length > 0 ? (
        <Panel>
          <ul>
            {threads.map((t) => (
              <RowLink
                key={t.id}
                href={`/inbox/${t.id}`}
                icon={
                  <span className={`block size-2 rounded-full ${t.unread ? "bg-primary" : "bg-transparent"}`}>{t.unread && <span className="sr-only">New</span>}</span>
                }
                title={<span className={t.unread ? "font-semibold" : ""}>{t.name ?? t.email}</span>}
                description={<span className={`line-clamp-1 ${t.unread ? "text-foreground/85" : ""}`}>{t.snippet || t.subject || "No words, just a file"}</span>}
                note={ago(t.last_at)}
              />
            ))}
          </ul>
        </Panel>
      ) : (
        <p className="text-sm text-muted-foreground">Nothing older.</p>
      )}
      <nav aria-label="Older and newer" className="flex gap-2">
        {before && (
          <Button asChild variant="outline" size="sm">
            <Link href="/inbox">Newest</Link>
          </Button>
        )}
        {older && (
          <Button asChild variant="outline" size="sm">
            <Link href={`/inbox?before=${encodeURIComponent(older)}`}>Older</Link>
          </Button>
        )}
      </nav>
    </div>
  );
}

function Empty({ address, started }: { address: string | null; started: boolean }) {
  if (address) return <EmptyState icon={MessageCircle} title="No messages yet" body={`When a fan answers one of your emails, it lands here and you can write back. Your address is ${address}.`} />;
  if (started) return <EmptyState icon={MessageCircle} title="Your inbox isn't on yet" body="Fans' replies go to your usual email for now." />;
  return (
    <EmptyState
      icon={MessageCircle}
      title="Say who your emails are from first"
      body="Fans see your name when an email arrives. Once that's set, their replies land here."
      action={
        <Button asChild className="font-semibold">
          <Link href="/emails">Set your name</Link>
        </Button>
      }
    />
  );
}
