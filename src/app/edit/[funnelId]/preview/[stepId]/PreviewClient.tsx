"use client";

// The draft as visitors will see it, with locks, timers and forms working
// (nothing is sent). Follows the editor's unsaved edits live through a
// BroadcastChannel, so it never waits for autosave.

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import type { Funnel } from "@/lib/types";
import { LiveRuntime } from "@/runtime/context";
import { BlockList, PageRoot } from "@/runtime/RenderPage";
import { draftChannel } from "@/editor/channel";

export function PreviewClient({ initial, stepId, link }: { initial: Funnel; stepId: string; link: string }) {
  const router = useRouter();
  const [funnel, setFunnel] = useState(initial);

  useEffect(() => {
    const ch = draftChannel(initial.id);
    if (!ch) return;
    ch.onmessage = (e: MessageEvent<Funnel>) => setFunnel(e.data);
    return () => ch.close();
  }, [initial.id]);

  const goToStep = useCallback((id: string, replace?: boolean) => router[replace ? "replace" : "push"](`/edit/${initial.id}/preview/${id}`), [router, initial.id]);

  const step = funnel.steps.find((s) => s.id === stepId) ?? funnel.steps[0];
  const index = funnel.steps.indexOf(step);

  return (
    <div className="flex min-h-dvh flex-col">
      <div className="flex items-center justify-between gap-3 bg-zinc-900 px-3 py-1.5 font-sans text-xs text-zinc-300">
        <span className="truncate">
          Preview · page {index + 1} of {funnel.steps.length}: {step.name}
        </span>
        <Link href={`/edit/${initial.id}`} className="shrink-0 font-semibold text-white hover:underline">
          Back to the editor
        </Link>
      </div>
      <LiveRuntime funnel={funnel} step={step} link={link} onGoToStep={goToStep} isPreview>
        <PageRoot theme={funnel.theme} className="flex-1">
          <BlockList blocks={step.blocks} listRef={{ parentId: null, col: 0 }} />
        </PageRoot>
      </LiveRuntime>
    </div>
  );
}
