import type { Metadata } from "next";
import { Suspense } from "react";
import { PrivacyPage } from "@/fan/PrivacyPage";

export const metadata: Metadata = { title: "Privacy" };

export default function Page({ params }: PageProps<"/a/[handle]/privacy">) {
  return (
    <Suspense>
      <Load params={params} />
    </Suspense>
  );
}

async function Load({ params }: Pick<PageProps<"/a/[handle]/privacy">, "params">) {
  const { handle } = await params;
  return <PrivacyPage at={{ handle: handle.toLowerCase() }} />;
}
