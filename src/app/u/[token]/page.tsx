import type { Metadata } from "next";
import { io } from "next/cache";
import { Suspense } from "react";
import { createAdminClient } from "@/lib/supabase/admin";
import { UnsubscribeForm } from "./UnsubscribeForm";

// The unsubscribe link in every email: /u/{token}. Opening it only shows who
// it's for; the fan presses a button to leave, so email link checkers can't
// unsubscribe anyone by opening it (Spam Act 2003: it must work, and fast).

export const metadata: Metadata = { title: "Unsubscribe", robots: { index: false } };

export default function UnsubscribePage({ params }: PageProps<"/u/[token]">) {
  return (
    <main className="flex min-h-dvh items-center justify-center bg-zinc-100 p-4 font-sans text-zinc-900">
      <div className="w-full max-w-sm rounded-xl border border-zinc-200 bg-white p-6 text-center shadow-sm">
        <Suspense fallback={<p className="text-sm text-zinc-500">Loading…</p>}>
          <Lookup params={params} />
        </Suspense>
      </div>
    </main>
  );
}

async function Lookup({ params }: { params: PageProps<"/u/[token]">["params"] }) {
  await io();
  const { token } = await params;
  const admin = createAdminClient();
  const ok = /^[0-9a-f-]{36}$/i.test(token);
  const { data } = ok && admin ? await admin.rpc("fan_unsubscribe", { p_token: token, p_confirm: false }) : { data: null };
  const fan = data as { email: string; unsubscribed: boolean; artist: string | null } | null;
  if (!fan) {
    return (
      <>
        <h1 className="text-lg font-semibold">This link isn&apos;t right</h1>
        <p className="mt-2 text-sm text-zinc-600">Copy the whole link from the email and try again.</p>
      </>
    );
  }
  const from = fan.artist ? ` from ${fan.artist}` : "";
  if (fan.unsubscribed) {
    return (
      <>
        <h1 className="text-lg font-semibold">You&apos;re unsubscribed</h1>
        <p className="mt-2 text-sm text-zinc-600">
          {fan.email} won&apos;t get any more emails or texts{from}.
        </p>
      </>
    );
  }
  return <UnsubscribeForm token={token} email={fan.email} from={from} />;
}
