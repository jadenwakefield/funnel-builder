import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { lastUsed, myAddress } from "@/lib/funnels";
import { inboxDomain } from "@/lib/mail/run";
import { mySender } from "@/lib/mail/store";
import { pageRoot, withoutHttp } from "@/lib/site";
import { SetupForm } from "./SetupForm";

export const metadata: Metadata = { title: "Set up your account · Funnel Builder" };

// The first thing a new artist sees, and they can't skip it: the home page and
// New funnel send them here until it's done. Without a sender, fans who join get
// no welcome email.
export default function SetupPage() {
  return (
    <main className="grid min-h-dvh place-items-center bg-zinc-100 px-4 py-8 font-sans text-zinc-900">
      <div className="w-full max-w-md rounded-xl bg-white p-6 shadow-sm">
        <h1 className="text-xl font-semibold">Set up your account</h1>
        <p className="mt-1 text-sm text-zinc-600">Do this once. You can change all of it later in Settings.</p>
        <Suspense fallback={<p className="mt-6 text-sm text-zinc-500">Loading…</p>}>
          <Body />
        </Suspense>
      </div>
    </main>
  );
}

async function Body() {
  const [{ sender, loginEmail }, last, address] = await Promise.all([mySender(), lastUsed(), myAddress()]);
  if (sender) redirect("/"); // done: changes are made in Settings
  const { handle } = address;
  // "artist-1a2b3c" is only a stand-in, until they have a name.
  const picked = handle && !/^artist-[0-9a-f]{6}$/.test(handle) ? handle : "";
  const before = address.site || !handle ? null : withoutHttp(pageRoot({ ...address, host: null })).slice(0, -handle.length);
  return (
    <SetupForm
      start={{ name: last.artist, replyTo: loginEmail, handle: picked }}
      before={before}
      askReply={!inboxDomain()}
    />
  );
}
