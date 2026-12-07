"use client";

import { useActionState } from "react";
import { sendMagicLink, type SignInState } from "@/app/actions/auth";

export function LoginForm() {
  const [state, action, pending] = useActionState<SignInState, FormData>(sendMagicLink, {});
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
      {state.error && (
        <p className="text-sm text-red-700" role="alert">
          {state.error}
        </p>
      )}
      <button type="submit" disabled={pending} className="w-full rounded-md bg-blue-600 py-2.5 text-sm font-semibold text-white disabled:opacity-60">
        {pending ? "Sending…" : "Email me a sign-in link"}
      </button>
    </form>
  );
}
