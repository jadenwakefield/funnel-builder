"use client";

// A small picture of a page, drawn by the same code fans get. Nothing in it can
// be pressed, and it loads no players.

import type { Funnel } from "@/lib/types";
import { EditorRuntime } from "@/runtime/context";
import { BlockList, PageRoot } from "@/runtime/RenderPage";

export function Thumb({ funnel, stepId, width, height, className = "" }: { funnel: Funnel; stepId?: string; width: number; height: number; className?: string }) {
  const step = funnel.steps.find((s) => s.id === stepId) ?? funnel.steps[0];
  const k = width / 390;
  return (
    <div aria-hidden inert className={`relative shrink-0 overflow-hidden select-none ${className}`} style={{ width, height, background: funnel.theme.background }}>
      <div className="pointer-events-none absolute top-0 left-0 grid origin-top-left overflow-hidden" style={{ width: 390, height: height / k, transform: `scale(${k})` }}>
        <EditorRuntime funnel={funnel} step={step} previewUnlocked={false} still>
          <PageRoot theme={funnel.theme}>
            <BlockList blocks={step.blocks} listRef={{ parentId: null, col: 0 }} />
          </PageRoot>
        </EditorRuntime>
      </div>
    </div>
  );
}
