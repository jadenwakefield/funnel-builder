"use client";

import { useState, useTransition } from "react";
import { deletePage, setPageLive } from "@/app/actions/unlocks";
import { danger, primary, quiet } from "@/lib/unlocks/ui";

export function LiveBar({ id, live, url, canGoLive }: { id: string; live: boolean; url: string; canGoLive: boolean }) {
  const [busy, start] = useTransition();
  const [error, setError] = useState("");
  const [copied, setCopied] = useState(false);

  const set = (on: boolean) => {
    if (!on && !window.confirm("Take this page offline? Fans with the link won't be able to open it.")) return;
    start(async () => setError((await setPageLive(id, on)).error ?? ""));
  };

  return (
    <section className="rounded-lg border border-zinc-200 bg-white p-4">
      <div className="flex flex-wrap items-center gap-2">
        <span className={`rounded-full px-2 py-0.5 text-xs ${live ? "bg-green-100 text-green-900" : "bg-zinc-100 text-zinc-600"}`}>{live ? "Live" : "Draft"}</span>
        <span className="min-w-0 flex-1 truncate text-sm text-zinc-700">{url}</span>
        {live ? (
          <>
            <button
              type="button"
              className={quiet}
              onClick={async () => {
                await navigator.clipboard.writeText(new URL(url, window.location.origin).href);
                setCopied(true);
              }}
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
      {!canGoLive && <p className="mt-2 text-sm text-zinc-600">Add a song snippet below and save. Then you can preview it and go live.</p>}
      {error && (
        <p role="alert" className="mt-2 text-sm text-red-700">
          {error}
        </p>
      )}
    </section>
  );
}
