import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { pageBySlug, publicPage } from "@/unlock/config";
import { stepNames } from "@/unlock/flow";
import { ListenAndOptin } from "@/unlock/ui/ListenAndOptin";
import { DraftBar, Shell } from "@/unlock/ui/parts";
import { Pixel } from "@/unlock/ui/Pixel";

// Steps 1 and 2: listen, then the email. This much works with no offer at all.

type Props = PageProps<"/unlock/[slug]">;

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const page = await pageBySlug((await params).slug);
  if (!page) return { title: "Not found" };
  const title = `${page.songTitle} · ${page.artist}`;
  const description = `Listen to ${page.songTitle} by ${page.artist}.`;
  return { title, description, openGraph: { title, description }, ...(page.live ? {} : { robots: { index: false } }) };
}

export default function UnlockPage({ params }: Props) {
  return (
    <Suspense fallback={<div className="min-h-dvh bg-[#0a0a0a]" />}>
      <Load params={params} />
    </Suspense>
  );
}

async function Load({ params }: { params: Props["params"] }) {
  const page = await pageBySlug((await params).slug);
  if (!page) notFound();
  return (
    <>
      <DraftBar live={page.live} />
      <Pixel id={page.pixelId} />
      <Shell step={1} steps={stepNames(page.plan)} artist={page.artist}>
        <ListenAndOptin pub={publicPage(page)} />
      </Shell>
    </>
  );
}
