"use client";

import { History } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { listVersions, type Version } from "@/app/actions/funnels";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { blockName } from "@/blocks/registry";
import type { Funnel } from "@/lib/types";
import { describeChanges } from "@/lib/versions";
import { PhonePreview } from "./PhonePreview";

// Every time a funnel went live, newest first: what changed, how it looked,
// and a button to bring it back. Bringing one back only changes the draft (and
// can be undone), so fans see nothing until the artist publishes.
export function HistoryDialog({ draft, onClose, onRestore }: { draft: Funnel; onClose: () => void; onRestore: (funnel: Funnel) => void }) {
  const [versions, setVersions] = useState<Version[] | null>(null);
  const [error, setError] = useState("");
  const [pickedId, setPickedId] = useState<string | null>(null);
  const [stepId, setStepId] = useState<string>();

  useEffect(() => {
    let on = true;
    listVersions(draft.id).then(
      (res) => {
        if (!on) return;
        if (res.ok) setVersions(res.versions);
        else setError(res.error);
      },
      () => on && setError("Couldn't load your versions. Check your connection and try again."),
    );
    return () => {
      on = false;
    };
  }, [draft.id]);

  const lines = useMemo(
    () =>
      (versions ?? []).map((v, i) => {
        const before = versions?.[i + 1];
        return { ...v, note: before ? describeChanges(before.funnel, v.funnel, blockName).join(". ") || "No changes" : "" };
      }),
    [versions],
  );
  const unpublished = useMemo(() => (versions?.[0] ? describeChanges(versions[0].funnel, draft, blockName) : []), [versions, draft]);
  const picked = lines.find((v) => v.id === pickedId) ?? lines[0];
  const same = useMemo(() => !!picked && describeChanges(picked.funnel, draft, blockName).length === 0, [picked, draft]);
  const pages = picked?.funnel.steps ?? [];
  const page = pages.find((s) => s.id === stepId) ?? pages[0];

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="flex h-[min(48rem,90dvh)] flex-col gap-0 overflow-hidden p-0 sm:max-w-4xl">
        <header className="border-b py-4 pr-14 pl-5">
          <DialogTitle className="leading-snug">Earlier versions</DialogTitle>
          <DialogDescription className="mt-0.5">One for each time you published. Bringing one back changes your draft, not the live page.</DialogDescription>
        </header>

        {error || !versions || !picked ? (
          <p className="p-5 text-sm text-muted-foreground" role={error ? "alert" : "status"}>
            {error || (versions ? "Nothing here yet. Your first version is saved when you publish." : "Loading your versions…")}
          </p>
        ) : (
          <div className="flex min-h-0 flex-1 flex-col md:flex-row">
            <div className="max-h-[38%] shrink-0 overflow-y-auto border-b p-3 md:max-h-none md:w-80 md:border-r md:border-b-0">
              {unpublished.length > 0 && (
                <p className="mb-3 rounded-lg bg-warn/12 px-3 py-2.5 text-sm text-foreground">
                  <strong className="font-semibold">Not live yet:</strong> {unpublished.join(". ")}.
                </p>
              )}
              <ol className="space-y-1">
                {lines.map((v, i) => (
                  <li key={v.id}>
                    <button
                      type="button"
                      aria-pressed={v.id === picked.id}
                      onClick={() => setPickedId(v.id)}
                      className={`w-full rounded-lg px-3 py-2.5 text-left text-sm ${v.id === picked.id ? "bg-accent ring-1 ring-foreground/30" : "hover:bg-accent/70"}`}
                    >
                      <span className="flex items-center justify-between gap-2 font-semibold">
                        {when(v.publishedAt)}
                        {i === 0 && <span className="rounded-full bg-ok/12 px-2 py-0.5 text-xs font-semibold text-ok">Live now</span>}
                      </span>
                      {v.note && <span className="mt-0.5 line-clamp-2 text-muted-foreground">{v.note}</span>}
                    </button>
                  </li>
                ))}
              </ol>
            </div>

            <div className="flex min-h-0 flex-1 flex-col gap-3 bg-secondary p-4">
              {pages.length > 1 && (
                <div role="group" aria-label="Page" className="flex shrink-0 gap-1 overflow-x-auto">
                  {pages.map((s) => (
                    <button
                      key={s.id}
                      type="button"
                      aria-pressed={s === page}
                      onClick={() => setStepId(s.id)}
                      className={`shrink-0 rounded-md px-3 py-1.5 text-sm ${s === page ? "bg-card font-semibold shadow-sm" : "text-muted-foreground hover:bg-accent"}`}
                    >
                      {s.name}
                    </button>
                  ))}
                </div>
              )}
              <PhonePreview key={`${picked.id}/${page.id}`} funnel={picked.funnel} stepId={page.id} className="min-h-0 flex-1" />
              <Button disabled={same} onClick={() => onRestore(picked.funnel)} className="shrink-0">
                <History className="size-4" aria-hidden />
                {same ? "Your draft already matches this" : picked.id === lines[0].id ? "Go back to what's live" : "Bring this version back"}
              </Button>
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}

function when(iso: string): string {
  const d = new Date(iso);
  const year = d.getFullYear() === new Date().getFullYear() ? undefined : ("numeric" as const);
  return `${d.toLocaleDateString("en-AU", { weekday: "short", day: "numeric", month: "short", year })}, ${d.toLocaleTimeString("en-AU", { hour: "numeric", minute: "2-digit" })}`;
}
