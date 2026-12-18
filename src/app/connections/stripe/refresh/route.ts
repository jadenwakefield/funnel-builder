import { NextResponse } from "next/server";
import { myConnection } from "@/lib/connect/store";
import { onboardingLink, platformStripe } from "@/lib/connect/stripe";
import { builderBase } from "../../origin";

// Stripe sends the artist here when their sign-up link has expired or was
// already used (a reload, the back button). Make a fresh link and go
// straight back, as Stripe's docs ask.
export async function GET(request: Request) {
  const me = await myConnection();
  if (!me) return NextResponse.redirect(new URL("/login", request.url));
  const accountId = me.row?.stripe_account_id;
  const platform = platformStripe();
  if (!accountId || !platform.ok) return NextResponse.redirect(new URL("/connections", request.url));
  try {
    return NextResponse.redirect(await onboardingLink(platform.stripe, accountId, await builderBase()));
  } catch (e) {
    // For example the artist removed the platform in their Stripe Dashboard.
    console.error(JSON.stringify({ scope: "connect", event: "refresh_failed", message: (e as Error).message }));
    return NextResponse.redirect(new URL("/connections?error=stripe", request.url));
  }
}
