import type { Metadata } from "next";
import { Suspense } from "react";
import { FunnelPage, funnelMetadata } from "@/fan/FunnelPage";

// A live funnel under an artist's link name: /a/{link name}/{funnel}/{page}. Fans see
// it on the shared address without the /a (src/proxy.ts).

type Props = PageProps<"/a/[handle]/[[...path]]">;

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { handle, path } = await params;
  return funnelMetadata({ handle: handle.toLowerCase() }, path);
}

export default function PublicPage(props: Props) {
  return (
    <Suspense fallback={<div className="min-h-dvh bg-zinc-950" />}>
      <Load {...props} />
    </Suspense>
  );
}

async function Load({ params, searchParams }: Props) {
  const [{ handle, path }, search] = await Promise.all([params, searchParams]);
  return <FunnelPage at={{ handle: handle.toLowerCase() }} path={path} search={search} />;
}
