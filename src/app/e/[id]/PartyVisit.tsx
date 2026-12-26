"use client";

import { useState } from "react";
import { PartyCard } from "@/blocks/party/PartyCard";
import type { PublicParty } from "@/runtime/fanApi";

// The party card on its own page. Somebody we don't know is sent to the
// artist's page with this party on it, or told to use their email.
export function PartyVisit({ id, party, fanKey, page }: { id: string; party: PublicParty; fanKey: string | null; page: string | null }) {
  const [saved, setSaved] = useState(party.saved);
  const [lost, setLost] = useState(false);
  return (
    <>
      <PartyCard
        id={id}
        party={party}
        fanKey={fanKey}
        known={!!fanKey}
        saved={saved}
        live
        link={typeof window === "undefined" ? "" : `${window.location.origin}/e/${id}`}
        onSaved={() => setSaved(true)}
        onJoin={() => (page ? window.location.assign(page) : setLost(true))}
      />
      {lost && (
        <p role="alert" className="mt-4 text-center text-[var(--fb-muted)]">
          Open this from the email you got. That&apos;s how we know it&apos;s you.
        </p>
      )}
    </>
  );
}
