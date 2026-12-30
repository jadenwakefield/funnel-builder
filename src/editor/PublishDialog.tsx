"use client";

// Two moments around publishing:
//   check  what's still broken or could be better; each line jumps to its block.
//   sender who their emails are from, asked once, right here.
//   live   it's published: the link, ready to copy or open.

import { ChevronRight, Check, Copy, ExternalLink, Lightbulb, TriangleAlert } from "lucide-react";
import { useContext, useState, type ReactNode } from "react";
import { useCopy } from "@/components/useCopy";
import { SenderForm } from "@/app/(app)/emails/SenderForm";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import type { Issue, Own } from "@/lib/checks";
import { funnelUrl } from "@/lib/site";
import { allBlocks } from "@/lib/tree";
import type { Funnel } from "@/lib/types";
import { OwnDomainLink } from "./OwnDomainLink";
import { RootContext } from "./RootContext";
import { Thumb } from "./Thumb";

export type PublishView = { kind: "check"; thenPublish: boolean } | { kind: "sender" } | { kind: "live"; slug: string };

function fullLink(root: string, slug: string) {
  const url = funnelUrl(root, slug);
  return url.startsWith("/") ? window.location.origin + url : url;
}

export function PublishDialog({
  view,
  issues,
  funnel,
  publishing,
  needsSender,
  onSender,
  onClose,
  onPublish,
  onJump,
}: {
  view: PublishView | null;
  issues: Issue[];
  funnel: Funnel;
  publishing: boolean;
  needsSender: NonNullable<Own["needsSender"]> | null;
  onSender: () => void;
  onClose: () => void;
  onPublish: () => void;
  onJump: (issue: Issue) => void;
}) {
  // Kept while the dialog fades out, so it doesn't empty first.
  const [last, setLast] = useState(view);
  if (view && view !== last) setLast(view);
  const shown = view ?? last;
  return (
    <Dialog open={!!view} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className={`max-h-[85dvh] gap-0 overflow-hidden p-0 ${shown?.kind === "live" ? "sm:max-w-3xl" : "sm:max-w-lg"}`}>
        {shown?.kind === "live" ? (
          <Live slug={shown.slug} funnel={funnel} />
        ) : shown?.kind === "sender" ? (
          <div className="min-w-0 overflow-y-auto p-6">
            <DialogTitle className="text-lg leading-snug">Who are your emails from?</DialogTitle>
            <DialogDescription className="mt-1 mb-5">Set this once. Every fan who joins then gets a welcome email straight away.</DialogDescription>
            <SenderForm bare sender={null} suggestedName={nameOn(funnel)} loginEmail={needsSender?.loginEmail ?? ""} inboxDomain={needsSender?.inboxDomain ?? null} onSaved={onSender} />
          </div>
        ) : shown ? (
          <Checklist issues={issues} funnel={funnel} thenPublish={shown.thenPublish} publishing={publishing} onClose={onClose} onPublish={onPublish} onJump={onJump} />
        ) : null}
      </DialogContent>
    </Dialog>
  );
}

const nameOn = (f: Funnel) =>
  f.steps
    .flatMap((s) => allBlocks(s.blocks))
    .map((b) => (b.type === "hero" ? String(b.props.artist ?? "").trim() : ""))
    .find((n) => n && n !== "Your artist name") ?? "";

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
    <div className="flex max-h-[85dvh] min-w-0 flex-col">
      <div className="px-6 pt-5 pr-14">
        <DialogTitle className="text-lg leading-snug">{fixes.length ? `${fixes.length} ${fixes.length === 1 ? "thing" : "things"} to fix` : "Ready to go live"}</DialogTitle>
        <DialogDescription className="mt-1">{fixes.length === 1 ? "Fans would run into this. Press it to go straight there." : fixes.length ? "Fans would run into these. Press one to go straight to it." : "Every button, link and unlock works."}</DialogDescription>
      </div>
      <div className="min-h-0 flex-1 space-y-5 overflow-y-auto px-3 py-4">
        {fixes.length > 0 && <IssueList issues={fixes} funnel={funnel} onJump={onJump} icon={<TriangleAlert className="mt-0.5 size-4 shrink-0 text-warn" aria-hidden />} />}
        {tips.length > 0 && (
          <div>
            <h3 className="mb-1.5 px-3 text-[0.8125rem] font-medium text-muted-foreground">Could be even better</h3>
            <IssueList issues={tips} funnel={funnel} onJump={onJump} icon={<Lightbulb className="mt-0.5 size-4 shrink-0 text-foreground" aria-hidden />} />
          </div>
        )}
      </div>
      <div className="flex flex-wrap justify-end gap-2 border-t px-6 py-4">
        <Button variant={thenPublish && fixes.length ? "secondary" : "ghost"} onClick={onClose}>
          {fixes.length ? "Keep editing" : "Close"}
        </Button>
        {thenPublish && (
          <Button variant={fixes.length ? "outline" : "default"} disabled={publishing} onClick={onPublish}>
            {publishing ? "Publishing…" : fixes.length ? "Publish anyway" : "Publish"}
          </Button>
        )}
      </div>
    </div>
  );
}

function IssueList({ issues, funnel, onJump, icon }: { issues: Issue[]; funnel: Funnel; onJump: (i: Issue) => void; icon: ReactNode }) {
  return (
    <ul>
      {issues.map((i, n) => (
        <li key={n}>
          <button type="button" onClick={() => onJump(i)} className="group flex w-full items-start gap-3 rounded-md px-3 py-2.5 text-left transition-colors hover:bg-foreground/[0.06]">
            {icon}
            <span className="min-w-0 flex-1">
              <span className="block text-sm leading-snug">{i.message}</span>
              <span className="mt-0.5 block text-xs text-muted-foreground">{i.does === "sender" ? "Your emails" : funnel.steps.find((s) => s.id === i.stepId)?.name}</span>
            </span>
            <ChevronRight className="mt-0.5 size-4 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5" aria-hidden />
          </button>
        </li>
      ))}
    </ul>
  );
}

// The moment it's all for: their own page, live, and the link ready to send.
function Live({ slug, funnel }: { slug: string; funnel: Funnel }) {
  const [copied, copyWords] = useCopy();
  const link = fullLink(useContext(RootContext), slug);
  const copy = () => copyWords(link);
  return (
    <div className="grid min-w-0 sm:grid-cols-[minmax(0,1fr)_17rem]">
      <div className="flex min-w-0 flex-col justify-center p-8 sm:py-14 sm:pl-10">
        <DialogTitle className="font-title text-3xl leading-tight tracking-tight">You&apos;re live</DialogTitle>
        <DialogDescription className="mt-2 text-[0.9375rem] text-pretty">Send this link to your fans, or put it in your bio.</DialogDescription>
        <p className="mt-6 rounded-md border bg-background px-3.5 py-3 text-sm font-medium [overflow-wrap:anywhere]">{link.replace(/^https?:\/\//, "")}</p>
        <div className="mt-3 flex flex-wrap gap-2">
          <Button onClick={copy} className="min-w-32 font-semibold">
            {copied ? <Check aria-hidden /> : <Copy aria-hidden />}
            <span aria-live="polite">{copied ? "Copied" : "Copy link"}</span>
          </Button>
          {/* ?fresh: the artist sees it as a new fan, and isn't counted in the stats. */}
          <Button asChild variant="outline">
            <a href={`${link}?fresh`} target="_blank" rel="noopener">
              See it as a fan <ExternalLink aria-hidden />
            </a>
          </Button>
        </div>
        <p className="mt-8 text-[0.8125rem] leading-relaxed text-pretty text-muted-foreground">
          Sharing it in a few places?{" "}
          <a href={`/analytics?funnel=${funnel.id}#share`} target="_blank" rel="noopener" className="font-medium text-foreground underline decoration-foreground/30 underline-offset-4 hover:decoration-foreground">
            Get a link and QR code for each
          </a>
          , and see which brings the most fans.
        </p>
        <OwnDomainLink before="Want your name at the front? " className="mt-3 text-[0.8125rem] leading-relaxed text-muted-foreground" />
      </div>
      <div className="relative h-[27rem] overflow-hidden bg-background max-sm:hidden" style={{ backgroundImage: `radial-gradient(90% 60% at 50% 100%, color-mix(in srgb, ${funnel.theme.accent} 34%, transparent), transparent)` }}>
        <div className="live-in absolute top-12 left-1/2 -ml-[6.75rem]">
          <Thumb funnel={funnel} width={216} height={420} className="rounded-t-[1.75rem] shadow-[0_0_0_5px_#26262a,0_30px_80px_rgb(0_0_0/0.7)]" />
        </div>
      </div>
    </div>
  );
}
