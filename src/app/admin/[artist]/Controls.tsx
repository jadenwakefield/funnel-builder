"use client";

import { useActionState } from "react";
import { note, pause, type AdminState } from "../actions";

const input = "mt-1 w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 text-base font-normal outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20 sm:text-sm";

function Problem({ state }: { state: AdminState }) {
  return state.error ? (
    <p role="alert" className="mt-2 text-sm text-red-700">
      {state.error}
    </p>
  ) : null;
}

export function PauseForm({ artistId }: { artistId: string }) {
  const [state, action, busy] = useActionState(pause.bind(null, artistId), {});
  return (
    <details className="mt-4">
      <summary className="w-fit cursor-pointer rounded-md border border-red-300 px-3 py-2 text-sm font-medium text-red-800 hover:bg-red-50">Pause their emails</summary>
      <form action={action} className="mt-3">
        <label className="block text-sm font-medium">
          Why? They&apos;ll see this.
          <input name="reason" maxLength={500} placeholder="Too many emails this week" className={input} />
        </label>
        <Problem state={state} />
        <button type="submit" disabled={busy} className="mt-3 rounded-lg bg-red-700 px-4 py-2 text-sm font-semibold text-white hover:bg-red-800 disabled:opacity-60">
          {busy ? "Pausing…" : "Pause now"}
        </button>
      </form>
    </details>
  );
}

export function NoteForm({ artistId, emailId, label }: { artistId: string; emailId: string | null; label: string }) {
  const [state, action, busy] = useActionState(note.bind(null, artistId, emailId), {});
  return (
    <form action={action}>
      <label className="block text-sm font-medium">
        {label}
        <textarea name="body" required maxLength={2000} rows={2} className={input} />
      </label>
      <Problem state={state} />
      <button type="submit" disabled={busy} className="mt-2 rounded-lg border border-zinc-300 px-4 py-2 text-sm font-medium hover:bg-zinc-50 disabled:opacity-60">
        {busy ? "Sending…" : "Send note"}
      </button>
    </form>
  );
}
