"use client";

import { useActionState, useState, type ReactNode } from "react";
import type { SenderRow } from "@/lib/mail/store";
import { saveSender } from "./actions";

// Who an artist's emails come from. Open the first time, then one line.

const input = "mt-1 w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 text-base outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20 sm:text-sm";

export function SenderForm({ sender, suggestedName, loginEmail }: { sender: SenderRow | null; suggestedName: string; loginEmail: string }) {
  const [state, action, busy] = useActionState(saveSender, {});
  const [open, setOpen] = useState(!sender);
  // Close it once it has saved (state is a new object for each save).
  const [seen, setSeen] = useState(state);
  if (state !== seen) {
    setSeen(state);
    if (state.saved) setOpen(false);
  }

  if (sender && !open) {
    return (
      <section className="flex flex-wrap items-center gap-3 rounded-lg border border-zinc-200 bg-white p-4 text-sm">
        <p className="min-w-0 flex-1">
          Your emails come from <strong>{sender.from_name}</strong>. Replies go to <strong className="break-all">{sender.reply_to}</strong>.
        </p>
        <button type="button" onClick={() => setOpen(true)} className="rounded-md border border-zinc-300 px-3 py-1.5 font-medium hover:bg-zinc-50">
          Change
        </button>
      </section>
    );
  }

  return (
    <form action={action} className="rounded-lg border border-zinc-200 bg-white p-4">
      <h2 className="font-semibold">Who are your emails from?</h2>
      {!sender && <p className="mt-1 text-sm text-zinc-600">Set this once. From then on, fans who join your funnels get a welcome email with their download.</p>}
      <div className="mt-4 space-y-4">
        <Field label="Your artist name">
          <input name="from_name" required maxLength={60} defaultValue={sender?.from_name ?? suggestedName} autoComplete="off" className={input} />
        </Field>
        <Field label="Replies go to" help="Fans can see this address.">
          <input name="reply_to" type="email" required maxLength={254} defaultValue={sender?.reply_to ?? loginEmail} className={input} />
        </Field>
        <Field label="Postal address (optional)" help="Shown at the bottom of every email. US law asks for one if you have fans there. A PO box is fine.">
          <input name="address" maxLength={200} defaultValue={sender?.address ?? ""} autoComplete="off" className={input} />
        </Field>
      </div>
      {state.error && (
        <p role="alert" className="mt-3 text-sm text-red-700">
          {state.error}
        </p>
      )}
      <div className="mt-4 flex gap-2">
        <button type="submit" disabled={busy} className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-60">
          {busy ? "Saving…" : "Save"}
        </button>
        {sender && (
          <button type="button" onClick={() => setOpen(false)} className="rounded-lg px-3 py-2 text-sm text-zinc-600 hover:bg-zinc-100">
            Cancel
          </button>
        )}
      </div>
    </form>
  );
}

function Field({ label, help, children }: { label: string; help?: string; children: ReactNode }) {
  return (
    <label className="block text-sm font-medium">
      {label}
      {children}
      {help && <span className="mt-1 block text-xs font-normal text-zinc-500">{help}</span>}
    </label>
  );
}
