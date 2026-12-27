import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { listMyFans } from "@/lib/fans";
import { AddFan } from "./AddFan";
import { FanList } from "./FanList";

export const metadata: Metadata = { title: "Your fans · Funnel Builder" };

export default function FansPage() {
  return (
    <main className="min-h-dvh bg-zinc-100 font-sans text-zinc-900">
      <header className="flex flex-wrap items-center gap-3 border-b border-zinc-200 bg-white px-4 py-3">
        <Link href="/" className="text-sm text-zinc-600 hover:text-zinc-900">
          ← Funnels
        </Link>
        <h1 className="flex-1 text-base font-semibold">Your fans</h1>
        <Link href="/fans/upload" className="rounded-md border border-zinc-300 px-3 py-1.5 text-sm font-medium hover:bg-zinc-50">
          Upload a list
        </Link>
        <a href="/api/fans" className="rounded-md bg-zinc-900 px-3 py-1.5 text-sm font-semibold text-white hover:bg-zinc-700">
          Download as a spreadsheet
        </a>
      </header>
      <div className="mx-auto max-w-5xl p-4">
        <AddFan />
        <Suspense fallback={<p className="text-sm text-zinc-500">Loading your fans…</p>}>
          <FanTable />
        </Suspense>
      </div>
    </main>
  );
}

async function FanTable() {
  const fans = await listMyFans().catch(() => null);
  if (!fans) return <p className="text-sm text-zinc-600">Couldn&apos;t load your fans. They&apos;re safe. Refresh to try again.</p>;
  if (fans.length === 0) {
    return <p className="text-sm text-zinc-600">No fans yet. When someone joins from one of your live funnels, they show up here. Already have a list? Upload it above.</p>;
  }
  // The consent text is for the spreadsheet. Leaving it out keeps this page light.
  return <FanList fans={fans.map((f) => ({ ...f, consent: undefined }))} />;
}
