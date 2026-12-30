"use client";

// Along the top: where you are on the left, and the way to a live funnel on
// the right. Undo, check, preview, publish, always in that order.

import { ChartNoAxesColumn, ChevronLeft, CircleCheck, Ellipsis, ExternalLink, Eye, History, Keyboard, Mail, Redo2, RotateCcw, TriangleAlert, Undo2 } from "lucide-react";
import Link from "next/link";
import { useContext, useMemo, useState, useTransition, type Dispatch } from "react";
import { toast } from "sonner";
import { publishFunnel } from "@/app/actions/funnels";
import { blockName } from "@/blocks/registry";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { settleTest } from "@/lib/abtest";
import { checkFunnel, type Issue } from "@/lib/checks";
import { funnelUrl, withoutHttp } from "@/lib/site";
import type { Funnel } from "@/lib/types";
import { describeChanges } from "@/lib/versions";
import { HistoryDialog } from "./HistoryDialog";
import { OwnContext } from "./OwnPicker";
import { PublishDialog, type PublishView } from "./PublishDialog";
import { RootContext } from "./RootContext";
import { starterFunnel, type Action, type EditorState } from "./store";

export type SaveStatus = { kind: "saved" } | { kind: "saving" } | { kind: "error"; message: string };

export function TopBar({
  state,
  calm,
  issues,
  dispatch,
  save,
  initialPublishedAt,
  initialLive,
  onJump,
  onUndoable,
  onRoot,
  onSender,
}: {
  state: EditorState;
  calm: Funnel; // the funnel a beat behind the typing
  issues: Issue[];
  dispatch: Dispatch<Action>;
  save: SaveStatus;
  initialPublishedAt: string | null;
  initialLive: Funnel | null;
  onJump: (issue: Issue) => void;
  onUndoable: (message: string) => void;
  onRoot: (root: string) => void;
  onSender: () => Promise<void>; // they said who their emails are from: check again
}) {
  const { funnel } = state;
  const [publishing, startPublish] = useTransition();
  const [published, setPublished] = useState(!!initialPublishedAt);
  const [live, setLive] = useState(initialLive);
  const [view, setView] = useState<PublishView | null>(null);
  const [showHistory, setShowHistory] = useState(false);
  const [showKeys, setShowKeys] = useState(false);
  const own = useContext(OwnContext);
  const link = funnelUrl(useContext(RootContext), funnel.slug);
  const toFix = issues.filter((i) => i.level === "fix").length;
  const upToDate = useMemo(() => !!live && describeChanges(live, calm, blockName).length === 0, [live, calm]);

  const publish = () =>
    startPublish(async () => {
      const sent = settleTest(funnel, live);
      try {
        const res = await publishFunnel(funnel.id, sent);
        if (res.ok) {
          setLive(sent);
          setPublished(true);
          onRoot(res.root); // their link name may have just come from the page
          setView({ kind: "live", slug: res.slug });
          return;
        }
        toast.error(res.error);
      } catch {
        toast.error("Couldn't publish. Check your connection and try again.");
      }
      setView(null);
    });

  return (
    <header className="z-40 flex h-14 shrink-0 items-center gap-1 border-b bg-background pr-2 pl-2 sm:pr-3">
      <Button asChild variant="ghost" size="icon" title="All your funnels">
        <Link href="/" aria-label="All your funnels">
          <ChevronLeft className="size-5" />
        </Link>
      </Button>
      <input
        aria-label="Funnel name"
        value={funnel.name}
        onChange={(e) => dispatch({ type: "updateFunnel", patch: { name: e.target.value } })}
        onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
        className="h-9 max-w-[38vw] min-w-16 truncate rounded-md px-2 text-[0.9375rem] font-semibold [field-sizing:content] hover:bg-foreground/[0.06] focus:bg-foreground/[0.06] sm:max-w-72"
      />
      <p aria-live="polite" className={`min-w-0 truncate px-1 text-[0.8125rem] max-sm:hidden ${save.kind === "error" ? "text-destructive" : "text-muted-foreground"}`}>
        {save.kind === "saved" ? "Saved" : save.kind === "saving" ? "Saving…" : save.message}
      </p>
      {save.kind === "error" && <TriangleAlert className="size-4 shrink-0 text-destructive sm:hidden" aria-label={save.message} />}

      <div className="ml-auto flex shrink-0 items-center gap-1">
        <Button variant="ghost" size="icon" title="Undo (Ctrl+Z)" aria-label="Undo" disabled={!state.past.length} onClick={() => dispatch({ type: "undo" })}>
          <Undo2 />
        </Button>
        <Button variant="ghost" size="icon" className="max-sm:hidden" title="Redo (Ctrl+Shift+Z)" aria-label="Redo" disabled={!state.future.length} onClick={() => dispatch({ type: "redo" })}>
          <Redo2 />
        </Button>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="ghost" size="icon" aria-label="More">
              <Ellipsis />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-60">
            {published && (
              <DropdownMenuItem asChild>
                <a href={link} target="_blank" rel="noopener">
                  <ExternalLink aria-hidden /> <span className="truncate">{withoutHttp(link)}</span>
                </a>
              </DropdownMenuItem>
            )}
            <DropdownMenuItem asChild>
              <Link href={`/analytics?funnel=${funnel.id}`}>
                <ChartNoAxesColumn aria-hidden /> Stats
              </Link>
            </DropdownMenuItem>
            <DropdownMenuItem asChild>
              <Link href={`/edit/${funnel.id}/emails`}>
                <Mail aria-hidden /> Follow-up emails
              </Link>
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            {published && (
              <DropdownMenuItem onSelect={() => setShowHistory(true)}>
                <History aria-hidden /> Earlier versions
              </DropdownMenuItem>
            )}
            <DropdownMenuItem
              onSelect={() => {
                // Only the draft changes, and Undo brings it back.
                const { id, name, slug } = funnel;
                dispatch({ type: "replace", funnel: { ...starterFunnel(), id, name, slug } });
                onUndoable("Started again from the example");
              }}
            >
              <RotateCcw aria-hidden /> Start again
            </DropdownMenuItem>
            <DropdownMenuItem onSelect={() => setShowKeys(true)} className="max-lg:hidden">
              <Keyboard aria-hidden /> Keyboard shortcuts
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>

        <span className="mx-1.5 h-6 w-px bg-border max-sm:hidden" aria-hidden />

        <Button variant="ghost" onClick={() => setView({ kind: "check", thenPublish: false })} title="What to check before you go live" className="max-sm:px-2">
          {toFix ? <TriangleAlert className="text-warn" aria-hidden /> : <CircleCheck className="text-ok" aria-hidden />}
          {toFix ? (
            <span>
              {toFix}
              <span className="max-sm:sr-only"> to fix</span>
            </span>
          ) : (
            <span className="max-sm:sr-only">Ready</span>
          )}
        </Button>
        <Button asChild variant="outline" className="max-sm:hidden">
          <a href={`/edit/${funnel.id}/preview/${state.stepId}`} target="_blank" rel="noopener">
            <Eye aria-hidden /> Preview
          </a>
        </Button>
        <Button
          variant={upToDate && !publishing ? "secondary" : "default"}
          disabled={publishing || upToDate}
          onClick={() => (checkFunnel(funnel, undefined, own).some((i) => i.level === "fix") ? setView({ kind: "check", thenPublish: true }) : publish())}
          title={upToDate ? "Fans already see this version" : "Put this version live"}
          className="ml-1 font-semibold sm:min-w-24"
        >
          {publishing ? "Publishing…" : upToDate ? "Published" : "Publish"}
        </Button>
      </div>

      <PublishDialog
        view={view}
        issues={issues}
        funnel={funnel}
        publishing={publishing}
        onClose={() => setView(null)}
        onPublish={publish}
        needsSender={own?.needsSender ?? null}
        onSender={() => onSender().then(() => setView({ kind: "check", thenPublish: !upToDate }))}
        onJump={(issue) => {
          if (issue.does === "sender") return setView({ kind: "sender" });
          setView(null);
          onJump(issue);
        }}
      />
      {showHistory && (
        <HistoryDialog
          draft={funnel}
          onClose={() => setShowHistory(false)}
          onRestore={(old) => {
            // The funnel keeps its own id and web address.
            const { id, slug } = funnel;
            dispatch({ type: "replace", funnel: { ...old, id, slug } });
            setShowHistory(false);
            onUndoable("Brought that version back");
          }}
        />
      )}
      <Dialog open={showKeys} onOpenChange={setShowKeys}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Keyboard shortcuts</DialogTitle>
            <DialogDescription>None of these are needed. They&apos;re just quicker.</DialogDescription>
          </DialogHeader>
          <dl className="divide-y text-sm">
            {KEYS.map(([what, keys]) => (
              <div key={what} className="flex items-center justify-between gap-4 py-2">
                <dt>{what}</dt>
                <dd className="text-muted-foreground">{keys}</dd>
              </div>
            ))}
          </dl>
        </DialogContent>
      </Dialog>
    </header>
  );
}

const KEYS = [
  ["See every page", "Shift + 1"],
  ["See this page", "Shift + 2"],
  ["Zoom in or out", "Ctrl + scroll"],
  ["Move around", "Scroll, or Space + drag"],
  ["Move a block up or down", "Alt + arrows"],
  ["Duplicate a block", "Ctrl + D"],
  ["Delete a block", "Delete"],
  ["Undo", "Ctrl + Z"],
  ["Redo", "Ctrl + Shift + Z"],
] as const;
