"use client";

import Link from "next/link";
import { useActionState, useState, type ReactNode } from "react";
import { slugify } from "@/lib/slug";
import { finishSetup } from "./actions";

const input = "w-full min-w-0 rounded-lg border border-zinc-300 bg-white px-3 py-2.5 text-base outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20";

const linkFrom = (name: string) => (name.trim() ? slugify(name).slice(0, 40).replace(/-+$/, "") : "");

type Start = { name: string; replyTo: string; address: string; handle: string };

// before: what goes in front of their link name, or null when they can't pick one.
// askReply: false when replies land in the builder's Inbox.
export function SetupForm({ start, before, askReply }: { start: Start; before: string | null; askReply: boolean }) {
  const [state, action, busy] = useActionState(finishSetup, {});
  const [v, setV] = useState(start);
  // Their link follows their name until they type their own.
  const [ownLink, setOwnLink] = useState(!!start.handle);
  const set = (more: Partial<Start>) => setV((was) => ({ ...was, ...more }));

  return (
    <form action={action} className="mt-6 space-y-5">
      <Field label="Your artist name" help="Fans see this on your emails.">
        <input name="from_name" required maxLength={60} value={v.name} autoComplete="off" className={input} onChange={(e) => set({ name: e.target.value, ...(ownLink ? {} : { handle: linkFrom(e.target.value) }) })} />
      </Field>
      {before !== null && (
        <Field label="Your link" help={<>Your pages will be at <span className="break-all">{`${before}${linkFrom(v.handle) || "your-name"}/page-name`}</span></>}>
          <input name="handle" required minLength={2} maxLength={40} value={v.handle} autoComplete="off" autoCapitalize="none" spellCheck={false} className={input} onChange={(e) => { setOwnLink(true); set({ handle: e.target.value }); }} />
        </Field>
      )}
      {askReply && (
        <Field label="Where should fans' replies go?" help="Fans can see this email address.">
          <input name="reply_to" type="email" required maxLength={254} value={v.replyTo} className={input} onChange={(e) => set({ replyTo: e.target.value })} />
        </Field>
      )}
      <Field label="Postal address (optional)" help="Shown at the bottom of your emails. US law asks for one if you have fans there. A PO box is fine.">
        <input name="address" maxLength={200} value={v.address} autoComplete="off" className={input} onChange={(e) => set({ address: e.target.value })} />
      </Field>
      {state.error && (
        <p role="alert" className="rounded-md bg-red-50 px-3 py-2 text-sm text-red-800">
          {state.error}
        </p>
      )}
      <button type="submit" disabled={busy} className="w-full rounded-lg bg-blue-600 px-4 py-3 font-semibold text-white hover:bg-blue-700 disabled:opacity-60">
        {busy ? "Saving…" : "Save and make my first page"}
      </button>
      <p className="text-center text-sm">
        <Link href="/?later=1" className="text-zinc-600 underline hover:text-zinc-900">
          Do this later
        </Link>
      </p>
    </form>
  );
}

function Field({ label, help, children }: { label: string; help: ReactNode; children: ReactNode }) {
  return (
    <label className="block text-sm font-medium">
      <span className="mb-1 block">{label}</span>
      {children}
      <span className="mt-1 block text-xs font-normal text-zinc-600">{help}</span>
    </label>
  );
}
