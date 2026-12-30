"use client";

import { useMemo, useState } from "react";
import { newBlock } from "@/blocks/registry";
import { buildExtras, fillExtras, PARTY_ID, SURVEY_ID } from "@/editor/extras";
import { buildStarter, fillStarter, type StarterDetails, type StarterKind } from "@/editor/starters";
import type { Theme } from "@/lib/types";
import type { Drafts } from "@/runtime/fanApi";

// A starter with the artist's details in it, and the survey or party its pages
// need. Those aren't saved yet, so the pages get them through `drafts`.
export function useStarter(kind: StarterKind, details: StarterDetails, look?: Partial<Theme>) {
  // Built once, so the preview keeps its blocks (and its player) while typing.
  const [built] = useState(() => buildStarter(kind, newBlock));
  const [came] = useState(() => buildExtras(kind));
  const funnel = useMemo(() => fillStarter(built, details, look), [built, details, look]);
  const extras = useMemo(() => fillExtras(came, details, Intl.DateTimeFormat().resolvedOptions().timeZone), [came, details]);
  const drafts = useMemo(
    (): Drafts => ({
      surveys: extras.survey ? { [SURVEY_ID]: { ...extras.survey, purpose: extras.survey.purpose ?? "survey", price: extras.survey.price ?? "", closed: false, decided: false, artist: "" } } : {},
      parties: extras.party ? { [PARTY_ID]: { ...extras.party, replay: false, closed: false, saved: false, artist: "" } } : {},
    }),
    [extras],
  );
  return { funnel, extras, drafts };
}
