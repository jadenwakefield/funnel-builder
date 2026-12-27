import type { Metadata } from "next";
import { Suspense } from "react";
import { FunnelPage, funnelMetadata } from "@/fan/FunnelPage";

// A live funnel on an artist's own web address: /d/{address}/{funnel}/{page}. Fans
// only ever see the address itself (src/proxy.ts).

type Props = PageProps<"/d/[host]/[[...path]]">;

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { host, path } = await params;
  return funnelMetadata({ host: host.toLowerCase() }, path);
}

export default function PublicPage(props: Props) {
  return (
    <Suspense fallback={<div className="min-h-dvh bg-zinc-950" />}>
      <Load {...props} />
    </Suspense>
  );
}

async function Load({ params, searchParams }: Props) {
  const [{ host, path }, search] = await Promise.all([params, searchParams]);
  return <FunnelPage at={{ host: host.toLowerCase() }} path={path} search={search} />;
}
