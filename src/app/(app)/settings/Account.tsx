"use client";

import { useActionState, useState } from "react";
import { signOut } from "@/app/actions/auth";
import { changeEmail, signOutOthers, type AccountState } from "./accountActions";

const quiet = "rounded-md border border-input px-3 py-2 text-sm font-medium hover:bg-foreground/[0.045] disabled:opacity-60";

export function SignInEmail({ email, waiting }: { email: string; waiting: string }) {
  const [state, action, busy] = useActionState<AccountState, FormData>(changeEmail, {});
  const [open, setOpen] = useState(false);
  // Close it once the links are sent (state is a new object for each try).
  const [seen, setSeen] = useState(state);
  if (state !== seen) {
    setSeen(state);
    if (state.sent) setOpen(false);
  }

  return (
    <>
      <div className="flex flex-wrap items-center gap-3">
        <p className="min-w-0 flex-1 text-sm">
          You sign in with <strong className="break-all">{email}</strong>
        </p>
        {!open && (
          <button type="button" onClick={() => setOpen(true)} className={quiet}>
            Change
          </button>
        )}
      </div>
      {waiting && !open && (
        <p role="status" className="mt-3 rounded-md bg-warn/12 px-3 py-2 text-sm text-foreground">
          To switch to <strong className="break-all">{waiting}</strong>, press the link we sent to that inbox, and the one we sent to <strong className="break-all">{email}</strong>. Until you&apos;ve pressed both, nothing changes.
        </p>
      )}
      {open && (
        <form action={action} className="mt-4">
          <label className="block text-sm font-medium">
            New sign-in email
            <input
              name="email"
              type="email"
              required
              maxLength={254}
              autoComplete="email"
              className="mt-1 w-full rounded-lg border border-input bg-card px-3 py-2 text-base outline-none focus:border-ring focus:ring-3 focus:ring-ring/30 sm:text-sm"
            />
            <span className="mt-1 block text-xs font-normal text-muted-foreground">We&apos;ll send a link to both emails, to make sure it&apos;s you. Your funnels and fans stay where they are.</span>
          </label>
          {state.error && !busy && (
            <p role="alert" className="mt-3 text-sm text-destructive">
              {state.error}
            </p>
          )}
          <div className="mt-4 flex gap-2">
            <button type="submit" disabled={busy} className="rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground hover:bg-primary/90 disabled:opacity-60">
              {busy ? "Sending…" : "Send the links"}
            </button>
            <button type="button" onClick={() => setOpen(false)} className="rounded-lg px-3 py-2 text-sm text-muted-foreground hover:bg-accent/70">
              Cancel
            </button>
          </div>
        </form>
      )}
    </>
  );
}

export function SignOutButtons() {
  const [state, others, busy] = useActionState<AccountState>(signOutOthers, {});
  return (
    <>
      <div className="flex flex-wrap items-center gap-2">
        <form action={signOut}>
          <button type="submit" className={quiet}>
            Sign out
          </button>
        </form>
        <form action={others}>
          <button type="submit" disabled={busy} className={quiet}>
            {busy ? "Signing out…" : "Sign out my other devices"}
          </button>
        </form>
      </div>
      {!busy && (state.ok || state.error) && (
        <p role={state.error ? "alert" : "status"} className={`mt-3 text-sm ${state.error ? "text-destructive" : "text-ok"}`}>
          {state.ok ?? state.error}
        </p>
      )}
    </>
  );
}
