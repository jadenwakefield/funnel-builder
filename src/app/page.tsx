import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { signOut } from "@/app/actions/auth";
import { listMyFunnels, myRoot } from "@/lib/funnels";
import { isAdmin } from "@/lib/mail/admin";
import { myUnread } from "@/lib/mail/inboxStore";
import { mySender } from "@/lib/mail/store";
import { funnelUrl, withoutHttp } from "@/lib/site";
import { DuplicateButton } from "./DuplicateButton";
import { NewFunnelButton } from "./NewFunnelButton";

export const metadata: Metadata = { title: "Your funnels · Funnel Builder" };

async function AdminLink() {
  if (!(await isAdmin())) return null;
  return (
    <Link href="/admin" className="rounded-md px-3 py-1.5 text-sm font-medium text-zinc-800 hover:bg-zinc-100">
      Admin
    </Link>
  );
}

// How many people have written since the artist last looked.
async function Unread() {
  const n = await myUnread();
  if (!n) return null;
  return (
    <span className="ml-1.5 rounded-full bg-blue-600 px-1.5 py-0.5 text-xs font-semibold text-white tabular-nums">
      {n > 99 ? "99+" : n}
      <span className="sr-only"> new</span>
    </span>
  );
}

// Setting up comes first, and can't be skipped (src/app/setup/page.tsx).
async function SetupFirst() {
  if (!(await mySender()).sender) redirect("/setup");
  return null;
}

export default function Home() {
  return (
    <main className="min-h-dvh bg-zinc-100 font-sans text-zinc-900">
      <header className="flex flex-wrap items-center justify-between border-b border-zinc-200 bg-white px-4 py-3">
        <h1 className="flex-1 text-base font-semibold">Your funnels</h1>
        <Link href="/inbox" className="rounded-md px-3 py-1.5 text-sm font-medium text-zinc-800 hover:bg-zinc-100">
          Inbox
          <Suspense>
            <Unread />
          </Suspense>
        </Link>
        <Link href="/unlocks" className="rounded-md px-3 py-1.5 text-sm font-medium text-zinc-800 hover:bg-zinc-100">
          Unlock pages
        </Link>
        <Link href="/offers" className="rounded-md px-3 py-1.5 text-sm font-medium text-zinc-800 hover:bg-zinc-100">
          Offers
        </Link>
        <Link href="/analytics" className="rounded-md px-3 py-1.5 text-sm font-medium text-zinc-800 hover:bg-zinc-100">
          Stats
        </Link>
        <Link href="/fans" className="rounded-md px-3 py-1.5 text-sm font-medium text-zinc-800 hover:bg-zinc-100">
          Fans
        </Link>
        <Link href="/emails" className="rounded-md px-3 py-1.5 text-sm font-medium text-zinc-800 hover:bg-zinc-100">
          Emails
        </Link>
        <Link href="/surveys" className="rounded-md px-3 py-1.5 text-sm font-medium text-zinc-800 hover:bg-zinc-100">
          Surveys
        </Link>
        <Link href="/parties" className="rounded-md px-3 py-1.5 text-sm font-medium text-zinc-800 hover:bg-zinc-100">
          Parties
        </Link>
        <Link href="/settings" className="rounded-md px-3 py-1.5 text-sm font-medium text-zinc-800 hover:bg-zinc-100">
          Settings
        </Link>
        <Suspense>
          <AdminLink />
        </Suspense>
        <form action={signOut}>
          <button type="submit" className="rounded-md px-3 py-1.5 text-sm text-zinc-600 hover:bg-zinc-100">
            Sign out
          </button>
        </form>
      </header>
      <div className="mx-auto max-w-3xl space-y-4 p-4">
        <Suspense>
          <SetupFirst />
        </Suspense>
        <div className="flex justify-end">
          <NewFunnelButton />
        </div>
        <Suspense fallback={<p className="text-sm text-zinc-500">Loading your funnels…</p>}>
          <FunnelList />
        </Suspense>
      </div>
    </main>
  );
}

async function FunnelList() {
  const [funnels, root] = await Promise.all([listMyFunnels(), myRoot()]);
  if (funnels.length === 0) return <p className="text-sm text-zinc-600">No funnels yet. Make your first one above.</p>;
  return (
    <ul className="divide-y divide-zinc-200 overflow-hidden rounded-lg border border-zinc-200 bg-white">
      {funnels.map((f) => (
        <li key={f.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-4 py-3">
          <Link href={`/edit/${f.id}`} className="min-w-0 flex-1 truncate font-medium hover:underline">
            {f.name}
          </Link>
          <span className={`rounded-full px-2 py-0.5 text-xs ${f.publishedAt ? "bg-green-100 text-green-900" : "bg-zinc-100 text-zinc-600"}`}>
            {f.publishedAt ? "Live" : "Draft"}
          </span>
          {f.publishedAt && (
            <a href={funnelUrl(root, f.slug)} target="_blank" rel="noopener" className="text-sm text-blue-700 hover:underline">
              {withoutHttp(funnelUrl(root, f.slug))}
            </a>
          )}
          {f.publishedAt && (
            <Link href={`/analytics?funnel=${f.id}`} className="text-sm text-zinc-600 hover:text-zinc-900 hover:underline">
              Stats
            </Link>
          )}
          <DuplicateButton funnelId={f.id} name={f.name} />
        </li>
      ))}
    </ul>
  );
}
