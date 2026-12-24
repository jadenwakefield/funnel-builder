import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { findTest, holdScript, pickVersion } from "@/lib/abtest";
import { loadPublished } from "@/lib/funnels";
import { shareMetadata } from "@/lib/share";
import { PublicFunnel } from "./PublicFunnel";

// A live funnel: /f/{funnel} opens the first page, /f/{funnel}/{page} any other.
// Reads only the published snapshot (get_published_funnel), never the draft.

type Props = PageProps<"/f/[slug]/[[...step]]">;

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug, step } = await params;
  const funnel = await loadPublished(slug);
  if (!funnel) return { title: "Not found" };
  const page = funnel.steps.find((s) => s.slug === step?.[0]) ?? funnel.steps[0];
  return shareMetadata(funnel, page && page !== funnel.steps[0] ? page.name : undefined);
}

export default function PublicPage({ params }: Props) {
  return (
    <Suspense fallback={<div className="min-h-dvh bg-zinc-950" />}>
      <PublicLoader params={params} />
    </Suspense>
  );
}

async function PublicLoader({ params }: { params: Props["params"] }) {
  const { slug, step } = await params;
  if (step && step.length > 1) notFound();
  const funnel = await loadPublished(slug);
  if (!funnel) notFound();
  const page = step ? funnel.steps.find((s) => s.slug === step[0]) : funnel.steps[0];
  if (!page) notFound();
  const version = pickVersion();
  const test = findTest(funnel)?.block.test;
  return (
    <>
      {test && <script dangerouslySetInnerHTML={{ __html: holdScript(test.id, version) }} />}
      <PublicFunnel funnel={funnel} stepId={page.id} version={version} />
    </>
  );
}
