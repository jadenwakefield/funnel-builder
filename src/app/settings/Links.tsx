"use client";

import { Check, Copy } from "lucide-react";
import { useActionState, useState, useTransition } from "react";
import type { DnsRecord } from "@/lib/domains/domain";
import { checkDomainNow, saveHandle, startDomain, stopDomain, type LinkState } from "./linkActions";

// "Your links" in Settings: the artist's link name, and a web address of their own.

const input = "w-full min-w-0 rounded-lg border border-zinc-300 bg-white px-3 py-2 text-base outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20 sm:text-sm";
const quiet = "rounded-md border border-zinc-300 px-3 py-2 text-sm font-medium hover:bg-zinc-50 disabled:opacity-60";
const strong = "rounded-md bg-zinc-900 px-4 py-2 text-sm font-semibold text-white hover:bg-zinc-700 disabled:cursor-wait disabled:opacity-60";

const Problem = ({ children }: { children?: string }) =>
  children ? (
    <p role="alert" className="mt-3 text-sm text-red-700">
      {children}
    </p>
  ) : null;

// before: what comes in front of the name, "example.page/"
export function LinkName({ handle, before }: { handle: string; before: string }) {
  const [state, action, busy] = useActionState<LinkState, FormData>(saveHandle, {});
  const [open, setOpen] = useState(false);
  const [seen, setSeen] = useState(state);
  if (state !== seen) {
    setSeen(state);
    if (state.saved) setOpen(false);
  }
  if (!open) {
    return (
      <div className="flex flex-wrap items-center gap-3 text-sm">
        <p className="min-w-0 flex-1 break-words">
          Your links start with{" "}
          <strong className="break-all">
            {before}
            {handle}
          </strong>
          .
        </p>
        <button type="button" onClick={() => setOpen(true)} className={quiet}>
          Change
        </button>
      </div>
    );
  }
  return (
    <form action={action}>
      <label htmlFor="link-name" className="text-sm font-medium">
        Your name in your links
      </label>
      <span className="mt-1 flex items-center gap-1">
        <span className="shrink-0 text-sm text-zinc-600">{before}</span>
        <input id="link-name" name="handle" required minLength={2} maxLength={40} defaultValue={handle} autoComplete="off" autoCapitalize="none" spellCheck={false} className={input} />
      </span>
      <p className="mt-1 text-xs text-zinc-500">Links you&apos;ve already shared keep working.</p>
      <Problem>{state.error}</Problem>
      <div className="mt-4 flex gap-2">
        <button type="submit" disabled={busy} className={strong}>
          {busy ? "Saving…" : "Save"}
        </button>
        <button type="button" onClick={() => setOpen(false)} className="rounded-md px-3 py-2 text-sm text-zinc-600 hover:bg-zinc-100">
          Cancel
        </button>
      </div>
    </form>
  );
}

export function StartDomain() {
  const [state, action, busy] = useActionState<LinkState, FormData>(startDomain, {});
  return (
    <form action={action} className="mt-3">
      <label htmlFor="own-address" className="text-sm font-medium">
        The address you want
      </label>
      <span className="mt-1 flex gap-2">
        <input id="own-address" name="host" required maxLength={200} placeholder="fans.yourname.com" autoComplete="off" autoCapitalize="none" spellCheck={false} className={input} />
        <button type="submit" disabled={busy} className={`${strong} shrink-0`}>
          {busy ? "One moment…" : "Next"}
        </button>
      </span>
      <Problem>{state.error}</Problem>
    </form>
  );
}

function CopyLine({ label, value }: { label: string; value: string }) {
  const [copied, setCopied] = useState(false);
  const copy = () =>
    navigator.clipboard?.writeText(value).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    });
  return (
    <div className="flex items-center gap-3 px-3 py-2">
      <dt className="w-20 shrink-0 text-zinc-500">{label}</dt>
      <dd className="min-w-0 flex-1 font-mono text-[13px] break-all">{value}</dd>
      <button type="button" onClick={copy} aria-label={`Copy ${label.toLowerCase()}`} className="shrink-0 rounded-md p-1.5 text-zinc-600 hover:bg-zinc-100">
        {copied ? <Check className="size-4 text-green-700" /> : <Copy className="size-4" />}
      </button>
    </div>
  );
}

const RecordBox = ({ record }: { record: DnsRecord }) => (
  <dl className="mt-2 divide-y divide-zinc-200 rounded-lg border border-zinc-200 text-sm">
    <CopyLine label="Type" value={record.type} />
    <CopyLine label="Name" value={record.name} />
    <CopyLine label="Points to" value={record.value} />
  </dl>
);

// The one job they do somewhere else. lost: it was connected, and the record has gone.
export function DomainSteps({ host, main, record, lost }: { host: string; main: string; record: DnsRecord; lost: boolean }) {
  const [state, setState] = useState<LinkState>({});
  const [busy, start] = useTransition();
  const run = (job: () => Promise<LinkState>) =>
    start(async () => {
      setState({});
      setState(await job().catch(() => ({ error: "No connection. Check your internet and try again." })));
    });
  return (
    <div className="mt-3 text-sm">
      {lost ? (
        <p className="rounded-md bg-amber-50 px-3 py-2 text-amber-900">
          We can&apos;t see the record for <strong className="break-all">{host}</strong> any more. Your links have gone back to how they were, so fans can still get to your pages. Put this record back to fix it.
        </p>
      ) : (
        <p className="text-zinc-600">
          One job to do, and then <strong className="break-all text-zinc-900">{host}</strong> is ready.
        </p>
      )}
      <ol className="mt-4 list-decimal space-y-4 pl-5">
        <li>
          Sign in where you bought <strong className="break-all">{main}</strong> (GoDaddy, Namecheap, Squarespace and so on) and find its <strong>DNS</strong> settings.
        </li>
        <li>
          Add a new record with exactly this:
          <RecordBox record={record} />
          <span className="mt-1 block text-xs text-zinc-500">Leave everything else as it is. On Cloudflare, choose &quot;DNS only&quot; (the grey cloud).</span>
        </li>
        <li>Come back here and press the button.</li>
      </ol>
      {state.error && (
        <p role="status" className="mt-4 rounded-md bg-amber-50 px-3 py-2 text-amber-900">
          {state.error}
        </p>
      )}
      {state.extra && <RecordBox record={state.extra} />}
      <div className="mt-4 flex flex-wrap items-center gap-2">
        <button type="button" disabled={busy} onClick={() => run(checkDomainNow)} className={strong}>
          {busy ? "Checking…" : "Check it now"}
        </button>
        <button type="button" disabled={busy} onClick={() => run(stopDomain)} className="rounded-md px-3 py-2 text-sm text-zinc-600 hover:bg-zinc-100 disabled:opacity-60">
          Use a different address
        </button>
      </div>
    </div>
  );
}

export function DisconnectDomain({ host }: { host: string }) {
  const [busy, start] = useTransition();
  const [error, setError] = useState<string>();
  return (
    <>
      <button
        type="button"
        disabled={busy}
        onClick={() => {
          if (!window.confirm(`Disconnect ${host}? Links you've shared that start with ${host} will stop working. Your pages stay live at your other links.`)) return;
          start(async () => setError((await stopDomain().catch(() => ({ error: "No connection. Check your internet and try again." }) as LinkState)).error));
        }}
        className="rounded-md px-3 py-2 text-sm text-red-700 hover:bg-red-50 disabled:opacity-60"
      >
        {busy ? "Disconnecting…" : "Disconnect"}
      </button>
      <Problem>{error}</Problem>
    </>
  );
}
