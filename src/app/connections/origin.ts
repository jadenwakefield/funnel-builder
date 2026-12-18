import "server-only";
import { headers } from "next/headers";
import { returnBase } from "@/lib/connect/status";
import { APP_URL } from "@/lib/site";

// Where Stripe sends the artist back to: NEXT_PUBLIC_APP_URL online, or the
// address this request came to on this computer.
export async function builderBase(): Promise<string> {
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "";
  const proto = h.get("x-forwarded-proto") ?? (/^(localhost|127\.0\.0\.1)(:|$)/.test(host) ? "http" : "https");
  return returnBase(APP_URL, `${proto}://${host}`);
}
