import type { Metadata } from "next";
import { Suspense } from "react";
import { Door } from "@/components/shell/door";
import { devSignInAllowed } from "@/lib/supabase/admin";
import { LoginForm } from "./LoginForm";

export const metadata: Metadata = { title: "Sign in" };

export default function LoginPage() {
  return (
    <Door title="Sign in" body="We'll email you a link. No password needed.">
      <Suspense>
        <LoginForm devSignIn={devSignInAllowed()} />
      </Suspense>
    </Door>
  );
}
