import { connection } from "next/server";
import { Suspense } from "react";
import { getConfig, publicConfig } from "@/unlock/config";
import { ListenAndOptin } from "@/unlock/ui/ListenAndOptin";
import { NotReady, Shell } from "@/unlock/ui/parts";
import { Pixel } from "@/unlock/ui/Pixel";

// Steps 1 and 2: listen, then email unlock.
export default function UnlockPage() {
  return (
    <Suspense fallback={<div className="min-h-dvh bg-[#0a0a0a]" />}>
      <Load />
    </Suspense>
  );
}

async function Load() {
  await connection(); // settings are read per request, not baked in at build
  const cfg = getConfig();
  if (!cfg) return <NotReady />;
  const pub = publicConfig(cfg);
  return (
    <>
      <Pixel id={pub.pixelId} />
      <Shell step={1} artist={pub.artist}>
        <ListenAndOptin pub={pub} />
      </Shell>
    </>
  );
}
