"use client";

// The draft as visitors will see it, with locks, timers and forms working
// (nothing is sent). Follows the editor's unsaved edits live through a
// BroadcastChannel, so it never waits for autosave.

import { ChevronLeft } from "lucide-react";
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

  return (
    <div className="flex min-h-dvh flex-col">
      <div className="sticky top-0 z-50 flex h-12 items-center gap-3 border-b border-white/10 bg-[#121213] px-2 font-sans text-[0.8125rem] text-white">
        <Link href={`/edit/${initial.id}`} className="flex h-8 shrink-0 items-center gap-1 rounded-md pr-3 pl-1.5 font-medium transition-colors hover:bg-white/10">
          <ChevronLeft className="size-4" aria-hidden /> Back to the editor
        </Link>
        <span className="min-w-0 flex-1 truncate text-center text-white/60 max-sm:hidden">This is a preview. Everything works, and nothing is sent or counted.</span>
        <nav aria-label="Pages" className="ml-auto flex min-w-0 gap-0.5 overflow-x-auto [scrollbar-width:none]">
          {funnel.steps.map((s) => (
            <button
              key={s.id}
              type="button"
              aria-current={s.id === step.id ? "page" : undefined}
              onClick={() => goToStep(s.id)}
              className="h-8 shrink-0 rounded-md px-2.5 font-medium text-white/60 transition-colors hover:text-white aria-[current=page]:bg-white/12 aria-[current=page]:text-white"
            >
              {s.name}
            </button>
          ))}
        </nav>
      </div>
      <LiveRuntime funnel={funnel} step={step} link={link} onGoToStep={goToStep} isPreview>
        <PageRoot theme={funnel.theme} className="flex-1">
          <BlockList blocks={step.blocks} listRef={{ parentId: null, col: 0 }} />
        </PageRoot>
      </LiveRuntime>
    </div>
  );
}
