import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { lastUsed } from "@/lib/funnels";
import { canSend } from "@/lib/mail/run";
import { mySender, myStats } from "@/lib/mail/store";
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

async function Body() {
  const [{ sender, loginEmail }, stats, last] = await Promise.all([mySender(), myStats(), lastUsed()]);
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
      <SenderForm sender={sender} suggestedName={last.artist} loginEmail={loginEmail} />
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
