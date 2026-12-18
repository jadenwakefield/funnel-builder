import { NextResponse } from "next/server";
import { myConnection, saveStripeStatus } from "@/lib/connect/store";
import { accountStatus, platformStripe } from "@/lib/connect/stripe";

// Stripe sends the artist here after its sign-up pages. Stripe passes
// nothing back, and coming back doesn't mean it's finished, so the account
// is read from Stripe and its status saved.
export async function GET(request: Request) {
  const back = (q: string) => NextResponse.redirect(new URL(`/connections?${q}`, request.url));
  const me = await myConnection();
  if (!me) return NextResponse.redirect(new URL("/login", request.url));
  const accountId = me.row?.stripe_account_id;
  const platform = platformStripe();
  if (!accountId || !platform.ok) return back("stripe=back");
  try {
    const status = accountStatus(await platform.stripe.accounts.retrieve(accountId));
    await saveStripeStatus(accountId, status);
    return back(status.chargesEnabled ? "stripe=connected" : "stripe=back");
  } catch (e) {
    console.error(JSON.stringify({ scope: "connect", event: "return_failed", message: (e as Error).message }));
    return back("error=stripe");
  }
}
