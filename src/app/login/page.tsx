import type { Metadata } from "next";
import { Suspense } from "react";
import { APP_NAME } from "@/lib/app-name";
import { Door } from "@/components/shell/door";
import { Button } from "@/components/ui/button";
import { homeOf } from "@/lib/artist-os/menu";
import { devSignInAllowed } from "@/lib/supabase/admin";
import { LoginForm } from "./LoginForm";

export const metadata: Metadata = { title: "Sign in" };

// Artists sign in once, in Artist OS, and it opens Funnels for them. The emailed
// link stays for anyone who only uses the builder.
export default function LoginPage() {
  const artistOs = homeOf(process.env.ARTIST_OS_URL?.trim().replace(/\/$/, ""));
  if (artistOs)
    return (
      <Door title="Sign in" body="Funnels is part of The Front Row. One sign-in opens both.">
        <Button asChild size="lg" className="mt-8 h-11 w-full font-semibold">
          <a href={`${artistOs}/funnels`}>Sign in with {APP_NAME}</a>
        </Button>
        <details className="group mt-8 border-t pt-6">
          <summary className="cursor-pointer text-sm text-muted-foreground hover:text-foreground">Email me a link instead</summary>
          <Suspense>
            <LoginForm devSignIn={devSignInAllowed()} />
          </Suspense>
        </details>
      </Door>
    );
  return (
    <Door title="Sign in" body="We'll email you a link. No password needed.">
      <Suspense>
        <LoginForm devSignIn={devSignInAllowed()} />
      </Suspense>
    </Door>
  );
}
