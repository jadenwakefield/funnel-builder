"use client";

import { useSearchParams } from "next/navigation";
import { useActionState } from "react";
import { sendMagicLink, type SignInState } from "@/app/actions/auth";

export function LoginForm({ devSignIn }: { devSignIn: boolean }) {
  const [state, action, pending] = useActionState<SignInState, FormData>(sendMagicLink, {});
  const params = useSearchParams();
  const devError =
    params.get("dev_error") ??
    (params.get("error") === "link" ? "That sign-in link didn't work. It may have been used already or be too old. Ask for a new one." : null);
  if (state.sent) {
    return (
      <p className="mt-5 rounded-md bg-green-50 p-3 text-sm text-green-900" role="status">
        Check your inbox. We sent a sign-in link to <strong>{state.sent}</strong>.
      </p>
    );
  }
  return (
    <form action={action} className="mt-5 space-y-3">
      <label htmlFor="email" className="block text-sm font-medium">
        Email
      </label>
      <input
        id="email"
        name="email"
        type="email"
        required
        autoComplete="email"
        className="w-full rounded-md border border-zinc-300 px-3 py-2.5 text-base focus:border-blue-500 focus:ring-2 focus:ring-blue-500/30 focus:outline-none"
      />
      {devError && !state.error && (
        <p className="text-sm text-red-700" role="alert">
          {devError}
        </p>
      )}
      {state.error && (
        <p className="text-sm text-red-700" role="alert">
          {state.error}
        </p>
      )}
      <button type="submit" disabled={pending} className="w-full rounded-md bg-blue-600 py-2.5 text-sm font-semibold text-white disabled:opacity-60">
        {pending ? "Sending…" : "Email me a sign-in link"}
      </button>
      {devSignIn && (
        <div className="border-t border-zinc-200 pt-3">
          <button
            type="submit"
            formAction="/auth/dev-enter"
            formMethod="post"
            formNoValidate
            className="w-full rounded-md border border-zinc-300 py-2.5 text-sm font-semibold text-zinc-800 hover:bg-zinc-50"
          >
            Sign in without email
          </button>
          <p className="mt-2 text-xs text-zinc-500">
            Only on this computer while testing. Emails here go to the test mailbox at 127.0.0.1:54324, not your real inbox.
          </p>
        </div>
      )}
    </form>
  );
}
