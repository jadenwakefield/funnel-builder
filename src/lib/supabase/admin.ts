import "server-only";
import { createClient } from "@supabase/supabase-js";

// Service-role client: skips RLS. Server only, and only for the dev sign-in.
export function createAdminClient() {
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!key) return null;
  return createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, key, { auth: { persistSession: false, autoRefreshToken: false } });
}

// The dev sign-in works only under `next dev` against a database on this computer.
export function devSignInAllowed() {
  return process.env.NODE_ENV === "development" && /^http:\/\/(127\.0\.0\.1|localhost)[:/]/.test(process.env.NEXT_PUBLIC_SUPABASE_URL ?? "");
}
