"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useLayoutEffect, useMemo, useSyncExternalStore } from "react";
import { findTest, keepVersion, keptVersion, showPage, withVersion, type VersionKey } from "@/lib/abtest";
import type { Funnel } from "@/lib/types";
import { LiveRuntime } from "@/runtime/context";
import { BlockList, PageRoot } from "@/runtime/RenderPage";
import { useTrackView } from "@/runtime/useTrackView";
import { Pixel } from "@/unlock/ui/Pixel";

// A/B test: the server picks a version, and this device keeps it from then on,
// so a fan never sees the page change between visits or pages.
const never = () => () => {};

function useVersion(testId: string | undefined, picked: VersionKey): VersionKey {
  // The first render must match the server's page; the saved version comes straight after.
  const version = useSyncExternalStore(never, () => (testId && keptVersion(testId)) || picked, () => picked);
  useEffect(() => {
    // Never write over a saved one: at start-up `version` is still the server's pick.
    if (testId && !keptVersion(testId)) keepVersion(testId, version);
  }, [testId, version]);
  // The right version is on the page: show it (holdScript in abtest.ts).
  useLayoutEffect(() => {
    if (!testId || (keptVersion(testId) ?? version) === version) showPage();
  }, [testId, version]);
  return version;
}

// base: this funnel's address where the fan is now, for moving between its pages.
// link: the address to share. privacy: the artist's privacy page.
type Props = { funnel: Funnel; stepId: string; version: VersionKey; base: string; link: string; privacy: string };

export function PublicFunnel({ funnel: published, stepId, version: picked, base, link, privacy }: Props) {
  const test = useMemo(() => findTest(published), [published]);
  const testId = test?.block.test.id;
  const version = useVersion(testId, picked);
  const funnel = useMemo(() => withVersion(published, version), [published, version]);
  const router = useRouter();
  const step = funnel.steps.find((s) => s.id === stepId) ?? funnel.steps[0];
  const track = useTrackView(funnel.id, step.id); // visit analytics (live pages only, not the preview)
  const showsTest = test?.step.id === step.id;
  useEffect(() => {
    if (testId && showsTest && (keptVersion(testId) ?? version) === version) track("test", testId, version);
  }, [track, testId, showsTest, version, step.id]);
  // Blocks link to steps by id; the address uses the step's slug.
  const goToStep = useCallback(
    (id: string, replace?: boolean) => {
      const to = funnel.steps.find((s) => s.id === id);
      if (to) router[replace ? "replace" : "push"](to === funnel.steps[0] ? base : `${base}/${to.slug}`);
    },
    [funnel, base, router],
  );
  return (
    <LiveRuntime funnel={funnel} step={step} link={link} onGoToStep={goToStep} isPreview={false} version={version} track={track}>
      {/* Meta counts each page itself, moves between pages included. */}
      <Pixel id={funnel.theme.pixelId ?? ""} />
      <PageRoot theme={funnel.theme} className="min-h-dvh">
        {/* Each page fades in, so moving between steps feels like one flow. */}
        <div key={step.id} className="fb-fade">
          <BlockList blocks={step.blocks} listRef={{ parentId: null, col: 0 }} />
        </div>
        <p className="mt-10 text-center text-xs text-[var(--fb-muted)]">
          <a href={privacy} target="_blank" rel="noopener" className="underline-offset-4 hover:underline">
            Privacy
          </a>
        </p>
      </PageRoot>
    </LiveRuntime>
  );
}
