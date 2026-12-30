import { Page, PageHeader } from "@/components/shell/page";
import { LoadingState } from "@/components/shell/states";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { adminArtists, requireAdmin } from "@/lib/mail/admin";

export const metadata: Metadata = { title: "Admin: emails", robots: { index: false } };

// Every artist's sending at a glance, the ones to look at first on top.

export default function AdminPage() {
  return (
    <Page>
      <PageHeader title={<>Artists&apos; emails</>} />
      <div className="space-y-6">
        <Suspense fallback={<LoadingState label="Loading" />}>
          <Body />
        </Suspense>
      </div>
    </Page>
  );
}

const n = (v: number) => v.toLocaleString("en-AU");
const share = (part: number, all: number) => (all ? ` (${((part / all) * 100).toLocaleString("en-AU", { maximumFractionDigits: 1 })}%)` : "");
const day = new Intl.DateTimeFormat("en-AU", { day: "numeric", month: "short", timeZone: "Australia/Sydney" });

async function Body() {
  await requireAdmin();
  const artists = await adminArtists();
  if (!artists.length) return <p className="text-sm text-muted-foreground">Nobody has set up their emails yet.</p>;
  const sum = (key: "today" | "month") => n(artists.reduce((t, a) => t + a[key], 0));
  return (
    <>
      <p className="text-sm text-muted-foreground">
        <strong className="text-foreground">{sum("today")}</strong> sent today and <strong className="text-foreground">{sum("month")}</strong> this month, by everyone.
      </p>
      <div className="overflow-x-auto rounded-2xl bg-card ring-1 ring-foreground/[0.08]">
        <table className="w-full text-left text-sm">
          <thead className="border-b bg-secondary/50 text-xs text-muted-foreground">
            <tr className="align-bottom">
              <th className="px-3 py-2 font-semibold">Artist</th>
              {["Sent today", "Sent this month", "Marked as spam*", "Dead addresses*", "Unsubscribed*", "Last email"].map((h) => (
                <th key={h} className="px-3 py-2 text-right font-semibold">{h}</th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y tabular-nums">
            {artists.map((a) => (
              <tr key={a.artist_id} className="hover:bg-foreground/[0.045]">
                <td className="px-3 py-3">
                  <Link href={`/admin/${a.artist_id}`} className="font-medium underline decoration-foreground/30 underline-offset-4 hover:decoration-foreground">
                    {a.from_name}
                  </Link>
                  {a.paused_at && <span className="ml-2 inline-block rounded-full bg-destructive/10 px-2 py-0.5 text-xs whitespace-nowrap text-destructive">{a.paused_by === "auto" ? "Paused automatically" : "Paused by you"}</span>}
                </td>
                <td className="px-3 py-3 text-right whitespace-nowrap">{n(a.today)}</td>
                <td className="px-3 py-3 text-right whitespace-nowrap">{n(a.month)}</td>
                <td className={`px-3 py-3 text-right whitespace-nowrap ${a.complained ? "font-semibold text-destructive" : ""}`}>{n(a.complained)}{a.complained > 0 && share(a.complained, a.last_30)}</td>
                <td className={`px-3 py-3 text-right whitespace-nowrap ${a.bounced ? "font-semibold text-foreground" : ""}`}>{n(a.bounced)}{a.bounced > 0 && share(a.bounced, a.last_30)}</td>
                <td className="px-3 py-3 text-right whitespace-nowrap">{n(a.unsubscribed)}{a.unsubscribed > 0 && share(a.unsubscribed, a.last_30)}</td>
                <td className="px-3 py-3 text-right whitespace-nowrap text-muted-foreground">{a.last_sent_at ? day.format(new Date(a.last_sent_at)) : "None yet"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="text-xs text-muted-foreground">
        * In the last 30 days. Resend can stop everyone&apos;s emails if spam reports pass 0.08% or dead addresses pass 4% across all artists. An artist whose own numbers go bad is paused automatically.
      </p>
    </>
  );
}
