"use client";

// The draft as visitors will see it, with locks, timers and forms working.
// Reads the funnel saved by the editor in this browser and follows its edits live.
// Version 1b adds the real public pages at /f/{funnel}/{step}, read from the database.

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import type { Funnel } from "@/lib/types";
import { LiveRuntime } from "@/runtime/context";
import { BlockList, PageRoot } from "@/runtime/RenderPage";
import { loadFunnel, STORAGE_KEY } from "@/editor/store";

export function PreviewClient() {
  const router = useRouter();
  const { stepId } = useParams<{ stepId: string }>();
  const [funnel, setFunnel] = useState<Funnel | null>(null);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- loading from localStorage on the client
    setFunnel(loadFunnel());
    const onStorage = (e: StorageEvent) => {
      if (e.key === STORAGE_KEY) setFunnel(loadFunnel());
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, []);

  const goToStep = useCallback((id: string) => router.push(`/preview/${id}`), [router]);

  if (!funnel) return <div className="grid min-h-dvh place-items-center text-sm text-zinc-500">Loading the preview…</div>;
  const step = funnel.steps.find((s) => s.id === stepId) ?? funnel.steps[0];
  const index = funnel.steps.indexOf(step);

  return (
    <div className="flex min-h-dvh flex-col">
      <div className="flex items-center justify-between gap-3 bg-zinc-900 px-3 py-1.5 font-sans text-xs text-zinc-300">
        <span className="truncate">
          Preview · page {index + 1} of {funnel.steps.length}: {step.name}
        </span>
        <Link href="/" className="shrink-0 font-semibold text-white hover:underline">
          Back to the editor
        </Link>
      </div>
      <LiveRuntime funnel={funnel} step={step} onGoToStep={goToStep}>
        <PageRoot theme={funnel.theme} className="flex-1">
          <BlockList blocks={step.blocks} listRef={{ parentId: null, col: 0 }} />
        </PageRoot>
      </LiveRuntime>
    </div>
  );
}
