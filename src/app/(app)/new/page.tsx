import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { LoadingState } from "@/components/shell/states";
import { STARTERS } from "@/editor/starters";
import { canWrite, myAbout } from "@/lib/ai/write";
import { lastUsed } from "@/lib/funnels";
import { mySender } from "@/lib/mail/store";
import { StarterDetailsForm } from "./StarterDetailsForm";
import { StarterGallery } from "./StarterGallery";

export const metadata: Metadata = { title: "New funnel", robots: { index: false } };

export default function NewFunnelPage({ searchParams }: PageProps<"/new">) {
  return (
    <Suspense fallback={<LoadingState label="Loading the templates" />}>
      <New searchParams={searchParams} />
    </Suspense>
  );
}

async function New({ searchParams }: Pick<PageProps<"/new">, "searchParams">) {
  const [{ start }, used, about, { sender }] = await Promise.all([searchParams, lastUsed(), myAbout(), mySender()]);
  if (!sender) redirect("/setup");
  const last = { ...used, artist: used.artist || sender.from_name };
  const starter = STARTERS.find((s) => s.kind === start);
  if (!starter) return <StarterGallery last={last} />;
  return <StarterDetailsForm key={starter.kind} starter={starter} last={last} about={canWrite() ? about : null} />;
}
