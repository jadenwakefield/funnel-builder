import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { adminArtists, requireAdmin } from "@/lib/mail/admin";

export const metadata: Metadata = { title: "Admin: emails · Funnel Builder", robots: { index: false } };

// Every artist's sending at a glance, the ones to look at first on top.

export default function AdminPage() {
  return (
    <main className="min-h-dvh bg-zinc-100 font-sans text-zinc-900">
      <header className="flex items-center gap-3 border-b border-zinc-200 bg-white px-4 py-3">
        <Link href="/" className="text-sm text-zinc-600 hover:text-zinc-900">
          ← Funnels
        </Link>
        <h1 className="flex-1 text-base font-semibold">Artists&apos; emails</h1>
      </header>
      <div className="mx-auto max-w-5xl space-y-4 p-4">
        <Suspense fallback={<p className="text-sm text-zinc-500">Loading…</p>}>
          <Body />
        </Suspense>
      </div>
    </main>
  );
}

const n = (v: number) => v.toLocaleString("en-AU");
const share = (part: number, all: number) => (all ? ` (${((part / all) * 100).toLocaleString("en-AU", { maximumFractionDigits: 1 })}%)` : "");
const day = new Intl.DateTimeFormat("en-AU", { day: "numeric", month: "short", timeZone: "Australia/Sydney" });

async function Body() {
  await requireAdmin();
  const artists = await adminArtists();
  if (!artists.length) return <p className="text-sm text-zinc-600">Nobody has set up their emails yet.</p>;
  const sum = (key: "today" | "month") => n(artists.reduce((t, a) => t + a[key], 0));
  return (
    <>
      <p className="text-sm text-zinc-600">
        <strong className="text-zinc-900">{sum("today")}</strong> sent today and <strong className="text-zinc-900">{sum("month")}</strong> this month, by everyone.
      </p>
      <div className="overflow-x-auto rounded-lg border border-zinc-200 bg-white">
        <table className="w-full text-left text-sm">
          <thead className="border-b border-zinc-200 bg-zinc-50 text-xs text-zinc-600">
            <tr className="align-bottom">
              <th className="px-3 py-2 font-semibold">Artist</th>
              {["Sent today", "Sent this month", "Marked as spam*", "Dead addresses*", "Unsubscribed*", "Last email"].map((h) => (
                <th key={h} className="px-3 py-2 text-right font-semibold">{h}</th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-zinc-100 tabular-nums">
            {artists.map((a) => (
              <tr key={a.artist_id} className="hover:bg-zinc-50">
                <td className="px-3 py-3">
                  <Link href={`/admin/${a.artist_id}`} className="font-medium text-blue-700 hover:underline">
                    {a.from_name}
                  </Link>
                  {a.paused_at && <span className="ml-2 inline-block rounded-full bg-red-100 px-2 py-0.5 text-xs whitespace-nowrap text-red-900">{a.paused_by === "auto" ? "Paused automatically" : "Paused by you"}</span>}
                </td>
                <td className="px-3 py-3 text-right whitespace-nowrap">{n(a.today)}</td>
                <td className="px-3 py-3 text-right whitespace-nowrap">{n(a.month)}</td>
                <td className={`px-3 py-3 text-right whitespace-nowrap ${a.complained ? "font-semibold text-red-800" : ""}`}>{n(a.complained)}{a.complained > 0 && share(a.complained, a.last_30)}</td>
                <td className={`px-3 py-3 text-right whitespace-nowrap ${a.bounced ? "font-semibold text-amber-800" : ""}`}>{n(a.bounced)}{a.bounced > 0 && share(a.bounced, a.last_30)}</td>
                <td className="px-3 py-3 text-right whitespace-nowrap">{n(a.unsubscribed)}{a.unsubscribed > 0 && share(a.unsubscribed, a.last_30)}</td>
                <td className="px-3 py-3 text-right whitespace-nowrap text-zinc-600">{a.last_sent_at ? day.format(new Date(a.last_sent_at)) : "None yet"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="text-xs text-zinc-500">
        * In the last 30 days. Resend can stop everyone&apos;s emails if spam reports pass 0.08% or dead addresses pass 4% across all artists. An artist whose own numbers go bad is paused automatically.
      </p>
    </>
  );
}
