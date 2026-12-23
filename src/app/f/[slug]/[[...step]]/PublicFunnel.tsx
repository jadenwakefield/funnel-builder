"use client";

import { funnelPath } from "@/lib/site";
import { useRouter } from "next/navigation";
import { useCallback } from "react";
import type { Funnel } from "@/lib/types";
import { LiveRuntime } from "@/runtime/context";
import { BlockList, PageRoot } from "@/runtime/RenderPage";
import { useTrackView } from "@/runtime/useTrackView";

export function PublicFunnel({ funnel, stepId }: { funnel: Funnel; stepId: string }) {
  const router = useRouter();
  const step = funnel.steps.find((s) => s.id === stepId) ?? funnel.steps[0];
  const track = useTrackView(funnel.id, step.id); // visit analytics (live pages only, not the preview)
  // Blocks link to steps by id; the address uses the step's slug.
  const goToStep = useCallback(
    (id: string) => {
      const to = funnel.steps.find((s) => s.id === id);
      if (to) router.push(to === funnel.steps[0] ? funnelPath(funnel.slug) : funnelPath(funnel.slug, to.slug));
    },
    [funnel, router],
  );
  return (
    <LiveRuntime funnel={funnel} step={step} onGoToStep={goToStep} isPreview={false} track={track}>
      <PageRoot theme={funnel.theme} className="min-h-dvh">
        {/* Each page fades in, so moving between steps feels like one flow. */}
        <div key={step.id} className="fb-fade">
          <BlockList blocks={step.blocks} listRef={{ parentId: null, col: 0 }} />
        </div>
      </PageRoot>
    </LiveRuntime>
  );
}
