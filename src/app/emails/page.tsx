import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { lastUsed } from "@/lib/funnels";
import { canSend } from "@/lib/mail/run";
import { myEmails, myNotes, mySender, myStats } from "@/lib/mail/store";
import { newEmail } from "./actions";
import { Notes } from "./Notes";
import { SenderForm } from "./SenderForm";

export const metadata: Metadata = { title: "Emails · Funnel Builder" };

export default function EmailsPage() {
  return (
    <main className="min-h-dvh bg-zinc-100 font-sans text-zinc-900">
      <header className="flex items-center gap-3 border-b border-zinc-200 bg-white px-4 py-3">
        <Link href="/" className="text-sm text-zinc-600 hover:text-zinc-900">
          ← Funnels
        </Link>
        <h1 className="flex-1 text-base font-semibold">Emails</h1>
      </header>
      <div className="mx-auto max-w-3xl space-y-4 p-4">
        <Suspense fallback={<p className="text-sm text-zinc-500">Loading your emails…</p>}>
          <Body />
        </Suspense>
      </div>
    </main>
  );
}

const day = new Intl.DateTimeFormat("en-AU", { day: "numeric", month: "short", year: "numeric", timeZone: "Australia/Sydney" });
const BADGE = { draft: ["Draft", "bg-zinc-100 text-zinc-600"], sending: ["Sending", "bg-blue-100 text-blue-900"], sent: ["Sent", "bg-green-100 text-green-900"], stopped: ["Stopped", "bg-zinc-100 text-zinc-600"] } as const;

async function Body() {
  const [{ sender, loginEmail }, stats, last, emails, notes] = await Promise.all([mySender(), myStats(), lastUsed(), myEmails(), myNotes()]);
  const welcome = stats.get("welcome");
  const n = (v: number) => v.toLocaleString("en-AU");
  return (
    <>
      {!canSend() && (
        <p role="status" className="rounded-lg border border-amber-300 bg-amber-50 p-4 text-sm text-amber-950">
          Emails aren&apos;t switched on for this builder yet, so nothing is sent. You can still get everything ready.
        </p>
      )}
      {sender?.paused_at && (
        <p role="alert" className="rounded-lg border border-red-300 bg-red-50 p-4 text-sm text-red-900">
          <strong>Your emails are paused.</strong> {sender.pause_reason ? `Why: ${sender.pause_reason}. ` : ""}Your fans and funnels are safe. We&apos;ll be in touch to sort it out.
        </p>
      )}
      <Notes notes={notes} link />
      <SenderForm sender={sender} suggestedName={last.artist} loginEmail={loginEmail} />
      {sender && (
        <section className="overflow-hidden rounded-lg border border-zinc-200 bg-white">
          <div className="flex flex-wrap items-center gap-3 p-4">
            <div className="min-w-0 flex-1">
              <h2 className="font-semibold">Email your fans</h2>
              <p className="mt-1 text-sm text-zinc-600">Write once and send it to everyone, or to the fans in one city.</p>
            </div>
            <form action={newEmail}>
              <button type="submit" className="rounded-lg bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-blue-700">
                Write an email
              </button>
            </form>
          </div>
          {emails.length > 0 && (
            <ul className="divide-y divide-zinc-200 border-t border-zinc-200">
              {emails.map((e) => {
                const s = stats.get(e.id);
                return (
                  <li key={e.id}>
                    <Link href={`/emails/${e.id}`} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-4 py-3 hover:bg-zinc-50">
                      <span className="min-w-0 flex-1 truncate font-medium">{e.subject || "No subject yet"}</span>
                      {e.status !== "draft" && (
                        <span className="text-sm text-zinc-600 tabular-nums">
                          {n(s?.sent ?? 0)} of {n(e.total)}
                        </span>
                      )}
                      <span className="text-sm text-zinc-600">{day.format(new Date(e.sent_at ?? e.updated_at))}</span>
                      <span className={`rounded-full px-2 py-0.5 text-xs ${BADGE[e.status][1]}`}>{BADGE[e.status][0]}</span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      )}
      <section className="rounded-lg border border-zinc-200 bg-white p-4">
        <h2 className="font-semibold">Welcome emails</h2>
        <p className="mt-1 text-sm text-zinc-600">
          Every fan gets one as soon as they join, with their download if there is one. To change the words, open a funnel and press its email form.
        </p>
        {sender && (
          <p className="mt-3 text-sm">
            <strong className="tabular-nums">{n(welcome?.sent ?? 0)}</strong> sent
            {welcome && welcome.bounced > 0 && <> · {n(welcome.bounced)} went to addresses that don&apos;t exist</>}
          </p>
        )}
      </section>
    </>
  );
}
