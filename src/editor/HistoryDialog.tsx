"use client";

import { History, X } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { listVersions, type Version } from "@/app/actions/funnels";
import { blockName } from "@/blocks/registry";
import type { Funnel } from "@/lib/types";
import { describeChanges } from "@/lib/versions";
import { PhonePreview } from "./PhonePreview";

// Every time a funnel went live, newest first: what changed, how it looked,
// and a button to bring it back. Bringing one back only changes the draft (and
// can be undone), so fans see nothing until the artist publishes.
export function HistoryDialog({ draft, onClose, onRestore }: { draft: Funnel; onClose: () => void; onRestore: (funnel: Funnel) => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const [versions, setVersions] = useState<Version[] | null>(null);
  const [error, setError] = useState("");
  const [pickedId, setPickedId] = useState<string | null>(null);
  const [stepId, setStepId] = useState<string>();

  useEffect(() => {
    if (!ref.current?.open) ref.current?.showModal();
  }, []);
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
    <dialog
      ref={ref}
      onClose={onClose}
      onClick={(e) => e.target === e.currentTarget && onClose()}
      aria-labelledby="history-title"
      className="m-auto h-[min(48rem,90dvh)] w-[calc(100%-2rem)] max-w-4xl overflow-hidden rounded-2xl bg-white p-0 text-zinc-900 shadow-2xl backdrop:bg-zinc-950/50"
    >
      <div className="flex h-full flex-col whitespace-normal">
        <header className="flex items-start gap-3 border-b border-zinc-200 px-5 py-4">
          <div className="flex-1">
            <h2 id="history-title" className="text-lg font-bold">
              Versions
            </h2>
            <p className="text-sm text-zinc-600">One for each time you published. Bringing one back changes your draft, not the live page.</p>
          </div>
          <button type="button" onClick={onClose} aria-label="Close" className="rounded-md p-2 text-zinc-500 hover:bg-zinc-100">
            <X className="size-5" />
          </button>
        </header>

        {error || !versions || !picked ? (
          <p className="p-5 text-sm text-zinc-600" role={error ? "alert" : "status"}>
            {error || (versions ? "Nothing here yet. Your first version is saved when you publish." : "Loading your versions…")}
          </p>
        ) : (
          <div className="flex min-h-0 flex-1 flex-col md:flex-row">
            <div className="max-h-[38%] shrink-0 overflow-y-auto border-b border-zinc-200 p-3 md:max-h-none md:w-80 md:border-r md:border-b-0">
              {unpublished.length > 0 && (
                <p className="mb-3 rounded-lg bg-amber-50 px-3 py-2.5 text-sm text-amber-950">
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
                      className={`w-full rounded-lg px-3 py-2.5 text-left text-sm ${v.id === picked.id ? "bg-blue-50 ring-1 ring-blue-200" : "hover:bg-zinc-100"}`}
                    >
                      <span className="flex items-center justify-between gap-2 font-semibold">
                        {when(v.publishedAt)}
                        {i === 0 && <span className="rounded-full bg-green-100 px-2 py-0.5 text-xs font-semibold text-green-900">Live now</span>}
                      </span>
                      {v.note && <span className="mt-0.5 line-clamp-2 text-zinc-600">{v.note}</span>}
                    </button>
                  </li>
                ))}
              </ol>
            </div>

            <div className="flex min-h-0 flex-1 flex-col gap-3 bg-zinc-100 p-4">
              {pages.length > 1 && (
                <div role="group" aria-label="Page" className="flex shrink-0 gap-1 overflow-x-auto">
                  {pages.map((s) => (
                    <button
                      key={s.id}
                      type="button"
                      aria-pressed={s === page}
                      onClick={() => setStepId(s.id)}
                      className={`shrink-0 rounded-md px-3 py-1.5 text-sm ${s === page ? "bg-white font-semibold shadow-sm" : "text-zinc-600 hover:bg-zinc-200"}`}
                    >
                      {s.name}
                    </button>
                  ))}
                </div>
              )}
              <PhonePreview key={`${picked.id}/${page.id}`} funnel={picked.funnel} stepId={page.id} className="min-h-0 flex-1" />
              <button
                type="button"
                disabled={same}
                onClick={() => onRestore(picked.funnel)}
                className="flex shrink-0 items-center justify-center gap-2 rounded-md bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-blue-700 disabled:bg-zinc-300 disabled:text-zinc-600"
              >
                <History className="size-4" aria-hidden />
                {same ? "Your draft already matches this" : picked.id === lines[0].id ? "Go back to what's live" : "Bring this version back"}
              </button>
            </div>
          </div>
        )}
      </div>
    </dialog>
  );
}

function when(iso: string): string {
  const d = new Date(iso);
  const year = d.getFullYear() === new Date().getFullYear() ? undefined : ("numeric" as const);
  return `${d.toLocaleDateString("en-AU", { weekday: "short", day: "numeric", month: "short", year })}, ${d.toLocaleTimeString("en-AU", { hour: "numeric", minute: "2-digit" })}`;
}
