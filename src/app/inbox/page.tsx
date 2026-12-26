import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { myThreads } from "@/lib/mail/inboxStore";
import { mySender } from "@/lib/mail/store";
import { ago } from "./when";

export const metadata: Metadata = { title: "Inbox · Funnel Builder" };

// What fans write back (docs/INBOX.md).

export default function InboxPage({ searchParams }: PageProps<"/inbox">) {
  return (
    <main className="min-h-dvh bg-zinc-100 font-sans text-zinc-900">
      <header className="flex items-center gap-3 border-b border-zinc-200 bg-white px-4 py-3">
        <Link href="/" className="text-sm text-zinc-600 hover:text-zinc-900">
          ← Funnels
        </Link>
        <h1 className="flex-1 text-base font-semibold">Inbox</h1>
      </header>
      <div className="mx-auto max-w-3xl p-4">
        <Suspense fallback={<p className="text-sm text-zinc-500">Loading your inbox…</p>}>
          <Body searchParams={searchParams} />
        </Suspense>
      </div>
    </main>
  );
}

async function Body({ searchParams }: { searchParams: PageProps<"/inbox">["searchParams"] }) {
  const { before } = await searchParams;
  const [{ threads, older }, { sender }] = await Promise.all([myThreads(typeof before === "string" ? before : undefined), mySender()]);
  if (!threads.length && !before) return <Empty address={sender?.inbox ?? null} started={!!sender} />;
  return (
    <>
      <ul className="divide-y divide-zinc-200 overflow-hidden rounded-lg border border-zinc-200 bg-white">
        {threads.map((t) => (
          <li key={t.id}>
            <Link href={`/inbox/${t.id}`} className="flex items-start gap-3 px-4 py-3 hover:bg-zinc-50">
              <span className={`mt-2 size-2 shrink-0 rounded-full ${t.unread ? "bg-blue-600" : ""}`}>{t.unread && <span className="sr-only">New</span>}</span>
              <span className="min-w-0 flex-1">
                <span className="flex items-baseline gap-3">
                  <span className={`min-w-0 flex-1 truncate ${t.unread ? "font-semibold" : "font-medium"}`}>{t.name ?? t.email}</span>
                  <span className="shrink-0 text-xs text-zinc-500">{ago(t.last_at)}</span>
                </span>
                <span className={`block truncate text-sm ${t.unread ? "text-zinc-900" : "text-zinc-600"}`}>{t.snippet || t.subject || "No words, just a file"}</span>
              </span>
            </Link>
          </li>
        ))}
      </ul>
      {!threads.length && <p className="text-sm text-zinc-600">Nothing older.</p>}
      <nav className="mt-4 flex gap-4 text-sm font-medium text-blue-700">
        {before && (
          <Link href="/inbox" className="hover:underline">
            ← Newest
          </Link>
        )}
        {older && (
          <Link href={`/inbox?before=${encodeURIComponent(older)}`} className="hover:underline">
            Older →
          </Link>
        )}
      </nav>
    </>
  );
}

function Empty({ address, started }: { address: string | null; started: boolean }) {
  return (
    <section className="rounded-lg border border-zinc-200 bg-white p-6 text-center">
      <h2 className="font-semibold">{address ? "No messages yet" : "Your inbox isn't on yet"}</h2>
      <p className="mx-auto mt-1 max-w-sm text-sm text-zinc-600">
        {address ? (
          <>
            When a fan answers one of your emails, it lands here and you can write back. Your address is <strong className="break-all">{address}</strong>.
          </>
        ) : started ? (
          "Fans' replies go to your usual email for now."
        ) : (
          <>
            First set who your emails are from, in{" "}
            <Link href="/settings" className="font-medium text-blue-700 hover:underline">
              Settings
            </Link>
            .
          </>
        )}
      </p>
    </section>
  );
}
