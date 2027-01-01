"use client";

import type { Funnel } from "@/lib/types";
import { EditorRuntime } from "@/runtime/context";
import { BlockList, PageRoot } from "@/runtime/RenderPage";

// One page on a phone, drawn by the same code fans get. Nothing in it can be
// pressed. className sets its height.
export function PhonePreview({ funnel, stepId, className = "" }: { funnel: Funnel; stepId?: string; className?: string }) {
  const step = funnel.steps.find((s) => s.id === stepId) ?? funnel.steps[0];
  return (
    <div className={`mx-auto w-full max-w-[390px] overflow-y-auto rounded-[2rem] border-[6px] border-zinc-900 bg-zinc-900 shadow-xl [scrollbar-width:none] ${className}`}>
      <div inert className="pointer-events-none">
        <EditorRuntime funnel={funnel} step={step} previewUnlocked={false} still>
          <PageRoot theme={funnel.theme} className="min-h-[44rem]">
            <BlockList blocks={step.blocks} listRef={{ parentId: null, col: 0 }} />
          </PageRoot>
        </EditorRuntime>
      </div>
    </div>
  );
}
