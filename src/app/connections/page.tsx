import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { telegramConfig } from "@/lib/alerts/telegram";
import { stripeState } from "@/lib/connect/status";
import { myConnection, saveStripeStatus, type Connection } from "@/lib/connect/store";
import { accountStatus, platformStripe } from "@/lib/connect/stripe";
import { createClient } from "@/lib/supabase/server";
import { connectStripe, disconnectStripe } from "./actions";
import { DisconnectButton, GoButton } from "./Buttons";
import { ConnectedPhone, ConnectPhone } from "./PhoneAlerts";

export const metadata: Metadata = { title: "Connections · Funnel Builder" };

// The artist's own accounts. Sales go straight into their Stripe account:
// the builder takes no cut. Printful and Kit come next (docs/SPEC.md).

type Search = PageProps<"/connections">["searchParams"];

export default function ConnectionsPage({ searchParams }: PageProps<"/connections">) {
  return (
    <main className="min-h-dvh bg-zinc-100 font-sans text-zinc-900">
      <header className="flex items-center gap-3 border-b border-zinc-200 bg-white px-4 py-3">
        <Link href="/" className="text-sm text-zinc-600 hover:text-zinc-900">
          ← Funnels
        </Link>
        <h1 className="flex-1 text-base font-semibold">Connections</h1>
      </header>
      <div className="mx-auto max-w-2xl space-y-4 p-4">
        <Suspense fallback={<p className="text-sm text-zinc-500">Loading your connections…</p>}>
          <Body searchParams={searchParams} />
        </Suspense>
      </div>
    </main>
  );
}

const MESSAGES: Record<string, { text: string; bad?: boolean }> = {
  "stripe=connected": { text: "Stripe is connected. Your funnels can take payments into your own account." },
  "stripe=back": { text: "Thanks. Stripe still needs a few details before you can take payments." },
  "stripe=disconnected": { text: "Stripe is disconnected here. Your Stripe account and its money stay as they are." },
  "error=setup": { text: "Payments aren't set up on this builder yet. Try again later.", bad: true },
  "error=connect_off": { text: "Stripe Connect isn't switched on for this builder yet. Try again later.", bad: true },
  "error=stripe": { text: "Stripe didn't answer. Try again in a minute.", bad: true },
};

const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

async function Body({ searchParams }: { searchParams: Search }) {
  const q = await searchParams;
  const me = await myConnection();
  if (!me) redirect("/login");
  const row = await freshStatus(me.row);
  const state = stripeState(row);

  const key = one(q.error) ? `error=${one(q.error)}` : one(q.stripe) ? `stripe=${one(q.stripe)}` : "";
  // "Thanks, needs details" makes no sense once it's connected.
  const msg = key === "stripe=back" && state === "connected" ? MESSAGES["stripe=connected"] : MESSAGES[key];

  return (
    <>
      {msg && (
        <p role="status" className={`rounded-md px-3 py-2 text-sm ${msg.bad ? "bg-red-50 text-red-800" : "bg-green-50 text-green-900"}`}>
          {msg.text}
        </p>
      )}

      <section className="rounded-lg border border-zinc-200 bg-white p-4">
        <div className="flex items-center gap-2">
          <h2 className="flex-1 font-semibold">Stripe</h2>
          {state === "connected" && <span className="rounded-full bg-green-100 px-2 py-0.5 text-xs text-green-900">Connected</span>}
          {state === "needs_details" && <span className="rounded-full bg-amber-100 px-2 py-0.5 text-xs text-amber-900">Needs details</span>}
        </div>

        {state === "none" && (
          <>
            <p className="mt-2 text-sm text-zinc-600">
              Take payments into your own Stripe account. Every sale is yours. Stripe charges its usual fee per payment, and the builder takes nothing.
            </p>
            <p className="mt-2 text-sm text-zinc-600">Stripe opens its own sign-up pages. Already use Stripe? Sign in there with your usual login.</p>
            <form action={connectStripe} className="mt-4">
              <GoButton busy="Opening Stripe…">Connect Stripe</GoButton>
            </form>
          </>
        )}

        {state === "needs_details" && (
          <>
            <p className="mt-2 text-sm text-zinc-600">Stripe needs a few more details before you can take payments. It only takes a few minutes.</p>
            <div className="mt-4 flex flex-wrap items-center gap-2">
              <form action={connectStripe}>
                <GoButton busy="Opening Stripe…">Finish setting up</GoButton>
              </form>
              <form action={disconnectStripe}>
                <DisconnectButton />
              </form>
            </div>
          </>
        )}

        {state === "connected" && (
          <>
            <p className="mt-2 text-sm text-zinc-600">Payments from your funnels go into your own Stripe account. Refunds and payouts are in your Stripe Dashboard.</p>
            <p className="mt-1 text-xs text-zinc-500">Account {row?.stripe_account_id}</p>
            <div className="mt-4 flex flex-wrap items-center gap-2">
              <a
                href="https://dashboard.stripe.com/"
                target="_blank"
                rel="noopener"
                className="rounded-md border border-zinc-300 px-3 py-2 text-sm font-medium hover:bg-zinc-50"
              >
                Open Stripe
              </a>
              <form action={disconnectStripe}>
                <DisconnectButton />
              </form>
            </div>
          </>
        )}
      </section>

      <PhoneAlerts artistId={me.userId} />

      <section className="rounded-lg border border-zinc-200 bg-white p-4 text-zinc-500">
        <h2 className="font-semibold">Printful</h2>
        <p className="mt-2 text-sm">Coming soon: print and post your merch from your own Printful store.</p>
      </section>
      <section className="rounded-lg border border-zinc-200 bg-white p-4 text-zinc-500">
        <h2 className="font-semibold">Kit</h2>
        <p className="mt-2 text-sm">Coming soon: add fans to your own Kit email list.</p>
      </section>
    </>
  );
}

// A Telegram message each time a new fan joins (docs/ALERTS.md).
async function PhoneAlerts({ artistId }: { artistId: string }) {
  const { data, error } = await (await createClient()).from("phone_alerts").select("chat_name, connected_at").eq("artist_id", artistId).maybeSingle();
  // No table yet (database update 0017) or no bot: say so, and keep the rest of the page.
  const ready = !error && !!telegramConfig(process.env);
  const on = ready && !!data?.connected_at;
  return (
    <section className="rounded-lg border border-zinc-200 bg-white p-4">
      <div className="flex items-center gap-2">
        <h2 className="flex-1 font-semibold">Phone alerts</h2>
        {on && <span className="rounded-full bg-green-100 px-2 py-0.5 text-xs text-green-900">Connected</span>}
      </div>
      <p className="mt-2 text-sm text-zinc-600">
        {on
          ? `New fans are sent to ${data.chat_name ? `${data.chat_name}'s` : "your"} Telegram as they join.`
          : "Get a Telegram message on your phone each time a new fan joins, with their name, email and city. It's free, and Telegram is a free app."}
      </p>
      {on ? <ConnectedPhone /> : ready ? <ConnectPhone /> : <p className="mt-2 text-sm text-zinc-500">Phone alerts aren&apos;t switched on for this builder yet.</p>}
    </section>
  );
}

// While Stripe still wants details, ask Stripe on each visit, so the page is
// right even if a webhook hasn't arrived (or isn't set up on this computer).
async function freshStatus(row: Connection | null): Promise<Connection | null> {
  if (!row?.stripe_account_id || row.stripe_charges_enabled) return row;
  const platform = platformStripe();
  if (!platform.ok) return row;
  try {
    const s = accountStatus(await platform.stripe.accounts.retrieve(row.stripe_account_id));
    if (s.chargesEnabled !== row.stripe_charges_enabled || s.detailsSubmitted !== row.stripe_details_submitted) {
      await saveStripeStatus(row.stripe_account_id, s);
    }
    return { ...row, stripe_charges_enabled: s.chargesEnabled, stripe_details_submitted: s.detailsSubmitted };
  } catch (e) {
    console.error(JSON.stringify({ scope: "connect", event: "status_failed", message: (e as Error).message }));
    return row;
  }
}
