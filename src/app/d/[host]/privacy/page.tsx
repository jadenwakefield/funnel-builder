import type { Metadata } from "next";
import { Suspense } from "react";
import { PrivacyPage } from "@/fan/PrivacyPage";

export const metadata: Metadata = { title: "Privacy" };

export default function Page({ params }: PageProps<"/d/[host]/privacy">) {
  return (
    <Suspense>
      <Load params={params} />
    </Suspense>
  );
}

async function Load({ params }: Pick<PageProps<"/d/[host]/privacy">, "params">) {
  const { host } = await params;
  return <PrivacyPage at={{ host: host.toLowerCase() }} />;
}
