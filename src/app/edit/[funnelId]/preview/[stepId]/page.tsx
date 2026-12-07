import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { loadDraft } from "@/lib/funnels";
import { PreviewClient } from "./PreviewClient";

export const metadata: Metadata = { title: "Preview · Funnel Builder", robots: { index: false } };

const Loading = () => <div className="grid min-h-dvh place-items-center text-sm text-zinc-500">Loading the preview…</div>;

export default function PreviewPage({ params }: PageProps<"/edit/[funnelId]/preview/[stepId]">) {
  return (
    <Suspense fallback={<Loading />}>
      <PreviewLoader params={params} />
    </Suspense>
  );
}

async function PreviewLoader({ params }: { params: PageProps<"/edit/[funnelId]/preview/[stepId]">["params"] }) {
  const { funnelId, stepId } = await params;
  const draft = await loadDraft(funnelId);
  if (!draft) notFound();
  return <PreviewClient initial={draft.funnel} stepId={stepId} />;
}
