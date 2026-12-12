"use client";

import { useActionState } from "react";
import { unsubscribe, type UnsubState } from "@/app/actions/fans";

export function UnsubscribeForm({ token, email, from }: { token: string; email: string; from: string }) {
  const [state, action, pending] = useActionState<UnsubState, FormData>(unsubscribe, {});
  if (state.done) {
    return (
      <div role="status">
        <h1 className="text-lg font-semibold">You&apos;re unsubscribed</h1>
        <p className="mt-2 text-sm text-zinc-600">
          {email} won&apos;t get any more emails or texts{from}.
        </p>
      </div>
    );
  }
  return (
    <form action={action}>
      <h1 className="text-lg font-semibold">Unsubscribe?</h1>
      <p className="mt-2 text-sm text-zinc-600">
        {email} will stop getting emails and texts{from}.
      </p>
      <input type="hidden" name="token" value={token} />
      <button
        type="submit"
        disabled={pending}
        className="mt-5 w-full rounded-md bg-zinc-900 px-4 py-2.5 text-sm font-semibold text-white hover:bg-zinc-700 disabled:opacity-60"
      >
        {pending ? "Unsubscribing…" : "Unsubscribe"}
      </button>
      {state.error && (
        <p role="alert" className="mt-3 text-sm text-red-600">
          {state.error}
        </p>
      )}
    </form>
  );
}
