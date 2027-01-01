import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { LoadingState } from "@/components/shell/states";
import { builderBase } from "@/app/connections/origin";
import { loadDraft } from "@/lib/funnels";
import { canSend } from "@/lib/mail/run";
import { giftIn } from "@/lib/mail/sequence";
import { mySender, mySequence } from "@/lib/mail/store";
import { welcomeFor } from "@/lib/mail/welcome";
import { linksTo, mySurveys } from "@/lib/surveys/store";
import { asked } from "@/lib/surveys/who";
import { allBlocks } from "@/lib/tree";
import { SequenceBuilder } from "./SequenceBuilder";

export const metadata: Metadata = { title: "Emails", robots: { index: false } };

// The emails fans get after they join this funnel, one after the other.

export default function SequencePage({ params }: PageProps<"/edit/[funnelId]/emails">) {
  return (
    <main data-app className="min-h-dvh bg-background font-sans text-foreground">
      <Suspense fallback={<LoadingState label="Loading your emails" className="mx-auto max-w-6xl p-8" />}>
        <Body params={params} />
      </Suspense>
    </main>
  );
}

const text = (v: unknown) => (typeof v === "string" ? v.trim() : "");

async function Body({ params }: { params: PageProps<"/edit/[funnelId]/emails">["params"] }) {
  const { funnelId } = await params;
  const [found, sequence, { sender, loginEmail }, surveys, base] = await Promise.all([loadDraft(funnelId), mySequence(funnelId), mySender(), mySurveys(), builderBase()]);
  if (!found) notFound();
  const { steps } = found.live ?? found.funnel; // what fans see, or the draft before it's live
  const blocks = steps.flatMap((s) => allBlocks(s.blocks));
  const form = blocks.find((b) => b.type === "form");
  const hero = blocks.find((b) => b.type === "hero");
  const gift = giftIn(steps);
  // The big title is a song's name when there's something to play. On a merch
  // or tour funnel it isn't, so the outline leaves a gap instead.
  const song = blocks.some((b) => b.type === "music" || b.type === "video") ? text(hero?.props.title) : "";
  return (
    <SequenceBuilder
      funnelId={funnelId}
      funnelName={found.funnel.name}
      sequence={sequence}
      sender={sender}
      loginEmail={loginEmail}
      canSend={canSend()}
      surveys={linksTo(surveys, base)}
      asked={surveys.map(asked)}
      gift={gift}
      welcome={welcomeFor({ ...form?.props, welcome: true }, gift || null)!}
      artist={sender?.from_name ?? text(hero?.props.artist).replace(/^Your artist name$/, "")}
      song={song === "Song title" ? "" : song}
      joinable={!found.live ? "not live" : form ? "yes" : "no form"}
    />
  );
}
