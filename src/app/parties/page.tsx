import { io } from "next/cache";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { stage } from "@/lib/events/event";
import { myParties } from "@/lib/events/store";
import { NewParty, When } from "./NewParty";

export const metadata: Metadata = { title: "Listening parties · Funnel Builder" };

export default function PartiesPage() {
  return (
    <main className="min-h-dvh bg-zinc-100 font-sans text-zinc-900">
      <header className="flex items-center gap-3 border-b border-zinc-200 bg-white px-4 py-3">
        <Link href="/" className="text-sm text-zinc-600 hover:text-zinc-900">
          ← Funnels
        </Link>
        <h1 className="flex-1 text-base font-semibold">Listening parties</h1>
      </header>
      <div className="mx-auto max-w-3xl space-y-4 p-4">
        <section className="rounded-lg border border-zinc-200 bg-white p-4">
          <h2 className="font-semibold">Play your music live, with your fans there</h2>
          <p className="mt-1 text-sm text-zinc-600">
            You stream it on your own YouTube or Zoom. We save people&apos;s spots, remind them the day before and an hour before, and send the replay to anyone who missed it.
          </p>
          <NewParty />
        </section>
        <Suspense fallback={<p className="text-sm text-zinc-500">Loading your parties…</p>}>
          <List />
        </Suspense>
      </div>
    </main>
  );
}

async function List() {
  const [parties, now] = await Promise.all([myParties(), clock()]);
  if (!parties.length) return null;
  return (
    <ul className="divide-y divide-zinc-200 overflow-hidden rounded-lg border border-zinc-200 bg-white">
      {parties.map((p) => (
        <li key={p.id}>
          <Link href={`/parties/${p.id}`} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-4 py-3 hover:bg-zinc-50">
            <span className="min-w-0 flex-1">
              <span className="block font-medium break-words">{p.title.trim() || "New listening party"}</span>
              <span className="block text-sm text-zinc-600">{p.starts_at ? <When at={p.starts_at} /> : "No date yet"}</span>
            </span>
            <span className="text-sm text-zinc-600">{p.saved.toLocaleString("en-AU")} saved a spot</span>
            <span className={`rounded-full px-2 py-0.5 text-xs ${!p.closed && p.starts_at && stage(p, now) !== "over" ? "bg-green-100 text-green-900" : "bg-zinc-100 text-zinc-600"}`}>
              {p.closed ? "Called off" : !p.starts_at ? "Draft" : { soon: "Coming up", on: "On now", over: "Finished" }[stage(p, now)]}
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}

// Read once per visit, along with the list.
const clock = async () => {
  await io();
  return Date.now();
};
