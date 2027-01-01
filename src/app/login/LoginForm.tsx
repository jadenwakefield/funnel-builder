"use client";

import { useSearchParams } from "next/navigation";
import { useActionState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { sendMagicLink, type SignInState } from "@/app/actions/auth";

export function LoginForm({ devSignIn }: { devSignIn: boolean }) {
  const [state, action, pending] = useActionState<SignInState, FormData>(sendMagicLink, {});
  const params = useSearchParams();
  const devError =
    params.get("dev_error") ??
    (params.get("error") === "link" ? "That sign-in link didn't work. It may have been used already or be too old. Ask for a new one." : null);
  if (state.sent) {
    return (
      <p className="mt-5 rounded-md bg-ok/12 p-3 text-sm text-ok" role="status">
        Check your inbox. We sent a sign-in link to <strong>{state.sent}</strong>.
      </p>
    );
  }
  return (
    <form action={action} className="mt-8 space-y-4">
      <label htmlFor="email" className="block text-sm font-medium">
        Email
      </label>
      <Input
        id="email"
        name="email"
        type="email"
        required
        autoComplete="email"
        className="h-11"
      />
      {devError && !state.error && (
        <p className="text-sm text-destructive" role="alert">
          {devError}
        </p>
      )}
      {state.error && (
        <p className="text-sm text-destructive" role="alert">
          {state.error}
        </p>
      )}
      <Button type="submit" size="lg" disabled={pending} className="h-11 w-full font-semibold">
        {pending ? "Sending…" : "Email me a sign-in link"}
      </Button>
      {devSignIn && (
        <div className="mt-6 border-t pt-6">
          <Button
            type="submit"
            formAction="/auth/dev-enter"
            formMethod="post"
            formNoValidate
            variant="outline"
            className="w-full"
          >
            Sign in without email
          </Button>
          <p className="mt-2 text-xs text-muted-foreground">
            Only on this computer while testing. Emails here go to the test mailbox at 127.0.0.1:54324, not your real inbox.
          </p>
        </div>
      )}
    </form>
  );
}
