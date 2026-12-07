import type { Metadata } from "next";
import { Suspense } from "react";
import { devSignInAllowed } from "@/lib/supabase/admin";
import { LoginForm } from "./LoginForm";

export const metadata: Metadata = { title: "Sign in · Funnel Builder" };

export default function LoginPage() {
  return (
    <main className="grid min-h-dvh place-items-center bg-zinc-100 px-4 font-sans text-zinc-900">
      <div className="w-full max-w-sm rounded-xl bg-white p-6 shadow-sm">
        <h1 className="text-xl font-semibold">Sign in</h1>
        <p className="mt-1 text-sm text-zinc-600">We&apos;ll email you a link. No password needed.</p>
        <Suspense>
          <LoginForm devSignIn={devSignInAllowed()} />
        </Suspense>
      </div>
    </main>
  );
}
