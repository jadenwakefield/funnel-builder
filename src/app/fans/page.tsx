import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { listMyFans } from "@/lib/fans";

export const metadata: Metadata = { title: "Your fans · Funnel Builder" };

const dateFmt = new Intl.DateTimeFormat("en-AU", { day: "numeric", month: "short", year: "numeric", timeZone: "Australia/Sydney" });

export default function FansPage() {
  return (
    <main className="min-h-dvh bg-zinc-100 font-sans text-zinc-900">
      <header className="flex items-center gap-3 border-b border-zinc-200 bg-white px-4 py-3">
        <Link href="/" className="text-sm text-zinc-600 hover:text-zinc-900">
          ← Funnels
        </Link>
        <h1 className="flex-1 text-base font-semibold">Your fans</h1>
        <a href="/api/fans" className="rounded-md bg-zinc-900 px-3 py-1.5 text-sm font-semibold text-white hover:bg-zinc-700">
          Download as a spreadsheet
        </a>
      </header>
      <div className="mx-auto max-w-5xl p-4">
        <Suspense fallback={<p className="text-sm text-zinc-500">Loading your fans…</p>}>
          <FanTable />
        </Suspense>
      </div>
    </main>
  );
}

async function FanTable() {
  const fans = await listMyFans();
  if (fans.length === 0) {
    return <p className="text-sm text-zinc-600">No fans yet. When someone joins from one of your live funnels, they show up here.</p>;
  }
  const active = fans.filter((f) => !f.unsubscribedAt).length;
  return (
    <>
      <p className="mb-3 text-sm text-zinc-600">
        {active} subscribed{fans.length > active ? ` · ${fans.length - active} unsubscribed` : ""}
      </p>
      <div className="overflow-x-auto rounded-lg border border-zinc-200 bg-white">
        <table className="w-full text-left text-sm">
          <thead className="border-b border-zinc-200 bg-zinc-50 text-xs font-semibold text-zinc-600">
            <tr>
              <th className="px-3 py-2">Email</th>
              <th className="px-3 py-2">First name</th>
              <th className="px-3 py-2">Mobile</th>
              <th className="px-3 py-2">Funnel</th>
              <th className="px-3 py-2">Joined</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-zinc-100">
            {fans.map((f) => (
              <tr key={f.id} className={f.unsubscribedAt ? "text-zinc-400" : ""}>
                <td className="px-3 py-2 font-medium">
                  {f.email}
                  {f.unsubscribedAt && <span className="ml-2 rounded-full bg-zinc-100 px-2 py-0.5 text-xs font-normal text-zinc-500">Unsubscribed</span>}
                </td>
                <td className="px-3 py-2">{f.name ?? ""}</td>
                <td className="px-3 py-2">{f.phone ?? ""}</td>
                <td className="px-3 py-2">{f.funnel ?? ""}</td>
                <td className="px-3 py-2 whitespace-nowrap">{dateFmt.format(new Date(f.joinedAt))}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
