import type { Metadata } from "next";
import { Suspense } from "react";
import { FunnelPage, funnelMetadata } from "@/fan/FunnelPage";

// A live funnel on the first artist's site: /f/{funnel} opens the first page,
// /f/{funnel}/{page} any other. Everyone else's are at /a and /d.

type Props = PageProps<"/f/[slug]/[[...step]]">;

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug, step = [] } = await params;
  return funnelMetadata({}, [slug, ...step]);
}

export default function PublicPage(props: Props) {
  return (
    <Suspense fallback={<div className="min-h-dvh bg-zinc-950" />}>
      <Load {...props} />
    </Suspense>
  );
}

async function Load({ params, searchParams }: Props) {
  const [{ slug, step = [] }, search] = await Promise.all([params, searchParams]);
  return <FunnelPage at={{}} path={[slug, ...step]} search={search} />;
}
