"use client";

import { useState, useTransition } from "react";
import { useCopy } from "@/components/useCopy";
import { deletePage, setPageLive } from "@/app/actions/unlocks";
import { Status } from "@/components/shell/page";
import { danger, primary, quiet } from "@/lib/unlocks/ui";

export function LiveBar({ id, live, url, canGoLive }: { id: string; live: boolean; url: string; canGoLive: boolean }) {
  const [busy, start] = useTransition();
  const [error, setError] = useState("");
  const [copied, copyWords] = useCopy();

  const set = (on: boolean) => {
    if (!on && !window.confirm("Take this page offline? Fans with the link won't be able to open it.")) return;
    start(async () => setError((await setPageLive(id, on)).error ?? ""));
  };

  return (
    <section className="rounded-2xl bg-card ring-1 ring-foreground/[0.08] p-4">
      <div className="flex flex-wrap items-center gap-2">
        <Status tone={live ? "ok" : "quiet"}>{live ? "Live" : "Draft"}</Status>
        <span className="min-w-0 flex-1 truncate text-sm text-foreground/85">{url}</span>
        {live ? (
          <>
            <button
              type="button"
              className={quiet}
              onClick={() => copyWords(new URL(url, window.location.origin).href)}
            >
              {copied ? "Copied" : "Copy link"}
            </button>
            <a href={url} target="_blank" rel="noopener" className={quiet}>
              Open
            </a>
            <button type="button" className={quiet} disabled={busy} onClick={() => set(false)}>
              Take offline
            </button>
          </>
        ) : (
          <>
            {canGoLive && (
              <a href={url} target="_blank" rel="noopener" className={quiet}>
                Preview
              </a>
            )}
            <button type="button" className={primary} disabled={busy || !canGoLive} onClick={() => set(true)}>
              {busy ? "Going live…" : "Go live"}
            </button>
            <button
              type="button"
              className={danger}
              disabled={busy}
              onClick={() => {
                if (window.confirm("Delete this page? Fans who joined from it stay in your Fans list.")) start(() => deletePage(id));
              }}
            >
              Delete
            </button>
          </>
        )}
      </div>
      {!canGoLive && <p className="mt-2 text-sm text-muted-foreground">Add a song snippet below and save. Then you can preview it and go live.</p>}
      {error && (
        <p role="alert" className="mt-2 text-sm text-destructive">
          {error}
        </p>
      )}
    </section>
  );
}
