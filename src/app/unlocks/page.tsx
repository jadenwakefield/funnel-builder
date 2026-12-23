import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { listMyPages } from "@/lib/unlocks/store";

export const metadata: Metadata = { title: "Unlock pages · Funnel Builder" };

export default function UnlocksPage() {
  return (
    <main className="min-h-dvh bg-zinc-100 font-sans text-zinc-900">
      <header className="flex items-center gap-3 border-b border-zinc-200 bg-white px-4 py-3">
        <Link href="/" className="text-sm text-zinc-600 hover:text-zinc-900">
          ← Funnels
        </Link>
        <h1 className="flex-1 text-base font-semibold">Unlock pages</h1>
        <Link href="/unlocks/new" className="rounded-md bg-zinc-900 px-3 py-1.5 text-sm font-semibold text-white hover:bg-zinc-700">
          New unlock page
        </Link>
      </header>
      <div className="mx-auto max-w-2xl space-y-4 p-4">
        <p className="text-sm text-zinc-600">Fans listen to your song, then enter their email. Add a free gift or something to buy whenever you&apos;re ready.</p>
        <Suspense fallback={<p className="text-sm text-zinc-500">Loading your pages…</p>}>
          <List />
        </Suspense>
      </div>
    </main>
  );
}

async function List() {
  const pages = await listMyPages();
  if (!pages.length) return <p className="rounded-lg border border-dashed border-zinc-300 p-6 text-center text-sm text-zinc-600">No unlock pages yet. All you need is a song snippet.</p>;
  return (
    <ul className="divide-y divide-zinc-100 rounded-lg border border-zinc-200 bg-white">
      {pages.map((p) => (
        <li key={p.id}>
          <Link href={`/unlocks/${p.id}`} className="flex items-center gap-3 px-4 py-3 hover:bg-zinc-50">
            <span className="min-w-0 flex-1">
              <span className="block truncate font-medium">{p.songTitle}</span>
              <span className="block truncate text-xs text-zinc-500">/unlock/{p.slug}</span>
            </span>
            <span className="text-sm text-zinc-600">
              {p.fans} {p.fans === 1 ? "fan" : "fans"}
            </span>
            <span className={`rounded-full px-2 py-0.5 text-xs ${p.live ? "bg-green-100 text-green-900" : "bg-zinc-100 text-zinc-600"}`}>{p.live ? "Live" : "Draft"}</span>
          </Link>
        </li>
      ))}
    </ul>
  );
}
