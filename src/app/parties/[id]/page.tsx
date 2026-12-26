import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { builderBase } from "@/app/connections/origin";
import { DEFAULT_THEME } from "@/editor/theme";
import { partyUrl } from "@/lib/events/event";
import { myParty, partyGuests } from "@/lib/events/store";
import { mySender } from "@/lib/mail/store";
import { PartyEditor } from "./PartyEditor";

export const metadata: Metadata = { title: "Listening party · Funnel Builder" };

export default function PartyPage({ params }: PageProps<"/parties/[id]">) {
  return (
    <main className="min-h-dvh bg-zinc-100 font-sans text-zinc-900">
      <Suspense fallback={<p className="p-4 text-sm text-zinc-500">Loading your party…</p>}>
        <Body params={params} />
      </Suspense>
    </main>
  );
}

async function Body({ params }: { params: PageProps<"/parties/[id]">["params"] }) {
  const { id } = await params;
  const [party, guests, { sender, loginEmail }, base] = await Promise.all([myParty(id), partyGuests(id), mySender(), builderBase()]);
  if (!party) notFound();
  return <PartyEditor row={party} guests={guests} sender={sender} loginEmail={loginEmail} link={partyUrl(base, id)} theme={DEFAULT_THEME} />;
}
