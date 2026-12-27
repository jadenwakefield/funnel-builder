"use client";

// Two moments around publishing:
//   check  what's still broken or could be better; each line jumps to its block.
//   live   it's published: the link, ready to copy or open.

import { ArrowRight, Check, Copy, ExternalLink, Lightbulb, TriangleAlert, X } from "lucide-react";
import { useContext, useEffect, useRef, useState, type ReactNode } from "react";
import type { Issue } from "@/lib/checks";
import { funnelUrl } from "@/lib/site";
import type { Funnel } from "@/lib/types";
import { RootContext } from "./RootContext";

export type PublishView = { kind: "check"; thenPublish: boolean } | { kind: "live"; slug: string };

function fullLink(root: string, slug: string) {
  const url = funnelUrl(root, slug);
  return url.startsWith("/") ? window.location.origin + url : url;
}

export function PublishDialog({
  view,
  issues,
  funnel,
  publishing,
  onClose,
  onPublish,
  onJump,
}: {
  view: PublishView | null;
  issues: Issue[];
  funnel: Funnel;
  publishing: boolean;
  onClose: () => void;
  onPublish: () => void;
  onJump: (issue: Issue) => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const open = view !== null;
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);

  return (
    <dialog
      ref={ref}
      onClose={onClose}
      onClick={(e) => e.target === e.currentTarget && onClose()}
      aria-labelledby="publish-title"
      className="m-auto whitespace-normal w-[calc(100%-2rem)] max-w-lg rounded-2xl bg-white p-0 text-zinc-900 shadow-2xl backdrop:bg-zinc-950/50"
    >
      {view && (
        <div className="relative flex max-h-[80dvh] flex-col">
          <button type="button" onClick={onClose} aria-label="Close" className="absolute top-3 right-3 rounded-md p-2 text-zinc-500 hover:bg-zinc-100">
            <X className="size-5" />
          </button>
          {view.kind === "live" ? (
            <Live slug={view.slug} id={funnel.id} />
          ) : (
            <Checklist issues={issues} funnel={funnel} thenPublish={view.thenPublish} publishing={publishing} onClose={onClose} onPublish={onPublish} onJump={onJump} />
          )}
        </div>
      )}
    </dialog>
  );
}

function Checklist({
  issues,
  funnel,
  thenPublish,
  publishing,
  onClose,
  onPublish,
  onJump,
}: {
  issues: Issue[];
  funnel: Funnel;
  thenPublish: boolean;
  publishing: boolean;
  onClose: () => void;
  onPublish: () => void;
  onJump: (issue: Issue) => void;
}) {
  const fixes = issues.filter((i) => i.level === "fix");
  const tips = issues.filter((i) => i.level === "tip");
  return (
    <>
      <div className="px-6 pt-6 pr-14">
        <h2 id="publish-title" className="text-lg font-bold">
          {fixes.length ? `${fixes.length} ${fixes.length === 1 ? "thing" : "things"} to fix` : "Ready to go live"}
        </h2>
        <p className="mt-1 text-sm text-zinc-600">
          {fixes.length ? "Fans would run into these. Press one to go straight to it." : "Every button, link and unlock works."}
        </p>
      </div>
      <div className="min-h-0 flex-1 space-y-5 overflow-y-auto px-6 py-4">
        {fixes.length > 0 && <IssueList issues={fixes} funnel={funnel} onJump={onJump} icon={<TriangleAlert className="mt-0.5 size-4 shrink-0 text-amber-600" aria-hidden />} />}
        {tips.length > 0 && (
          <div>
            <h3 className="mb-2 text-xs font-semibold text-zinc-500">Could be even better</h3>
            <IssueList issues={tips} funnel={funnel} onJump={onJump} icon={<Lightbulb className="mt-0.5 size-4 shrink-0 text-blue-600" aria-hidden />} />
          </div>
        )}
      </div>
      <div className="flex flex-wrap justify-end gap-2 border-t border-zinc-200 px-6 py-4">
        <button type="button" onClick={onClose} className="rounded-md px-4 py-2 text-sm font-semibold text-zinc-700 hover:bg-zinc-100">
          {fixes.length ? "Keep editing" : "Close"}
        </button>
        {thenPublish && (
          <button type="button" disabled={publishing} onClick={onPublish} className="rounded-md border border-zinc-300 px-4 py-2 text-sm font-semibold hover:bg-zinc-50 disabled:opacity-60">
            {publishing ? "Publishing…" : fixes.length ? "Publish anyway" : "Publish"}
          </button>
        )}
      </div>
    </>
  );
}

function IssueList({ issues, funnel, onJump, icon }: { issues: Issue[]; funnel: Funnel; onJump: (i: Issue) => void; icon: ReactNode }) {
  return (
    <ul className="divide-y divide-zinc-100 rounded-lg border border-zinc-200">
      {issues.map((i, n) => (
        <li key={n}>
          <button type="button" onClick={() => onJump(i)} className="group flex w-full items-start gap-3 px-3 py-2.5 text-left hover:bg-zinc-50">
            {icon}
            <span className="min-w-0 flex-1">
              <span className="block text-sm leading-snug">{i.message}</span>
              <span className="mt-0.5 block text-xs text-zinc-500">{funnel.steps.find((s) => s.id === i.stepId)?.name}</span>
            </span>
            <ArrowRight className="mt-0.5 size-4 shrink-0 text-zinc-400 transition-transform group-hover:translate-x-0.5" aria-hidden />
          </button>
        </li>
      ))}
    </ul>
  );
}

function Live({ slug, id }: { slug: string; id: string }) {
  const [copied, setCopied] = useState(false);
  const link = fullLink(useContext(RootContext), slug);
  const copy = () =>
    navigator.clipboard?.writeText(link).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    });
  return (
    <div className="px-6 py-8 text-center">
      <span className="fb-pop mx-auto flex size-14 items-center justify-center rounded-full bg-green-100 text-green-700">
        <Check className="size-7" strokeWidth={2.5} aria-hidden />
      </span>
      <h2 id="publish-title" className="mt-4 text-xl font-bold">
        You&apos;re live
      </h2>
      <p className="mt-1 text-sm text-zinc-600">Send this link to your fans.</p>
      <p className="mt-5 rounded-lg bg-zinc-100 px-4 py-3 text-sm font-semibold [overflow-wrap:anywhere]">{link.replace(/^https?:\/\//, "")}</p>
      <div className="mt-3 grid grid-cols-2 gap-2">
        <button type="button" onClick={copy} className="flex items-center justify-center gap-2 rounded-md bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-blue-700">
          {copied ? <Check className="size-4" aria-hidden /> : <Copy className="size-4" aria-hidden />}
          <span aria-live="polite">{copied ? "Copied" : "Copy link"}</span>
        </button>
        {/* ?fresh: the artist sees it as a new fan, and isn't counted in the stats. */}
        <a href={`${link}?fresh`} target="_blank" rel="noopener" className="flex items-center justify-center gap-2 rounded-md border border-zinc-300 px-4 py-2.5 text-sm font-semibold hover:bg-zinc-50">
          See it as a fan <ExternalLink className="size-4 text-zinc-400" aria-hidden />
        </a>
      </div>
      <p className="mt-5 text-sm text-zinc-600">
        Sharing it in a few places?{" "}
        <a href={`/analytics?funnel=${id}#share`} target="_blank" rel="noopener" className="font-medium text-blue-700 hover:underline">
          Get a link and QR code for each
        </a>
        , and see which brings the most fans.
      </p>
    </div>
  );
}
