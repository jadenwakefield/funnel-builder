import { csvResponse } from "@/lib/csv";
import { listMyFans } from "@/lib/fans";
import { createClient } from "@/lib/supabase/server";

// Fans as a spreadsheet (CSV) for the signed-in artist. RLS: their own only.

export async function GET() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return new Response("Sign in first.", { status: 401 });

  const fans = await listMyFans().catch(() => null);
  if (!fans) return new Response("Couldn't load your fans. Try again in a minute.", { status: 503 });
  return csvResponse(
    [
      ["Email", "First name", "Mobile", "Country", "City", "Funnel", "Makes music", "Joined", "Subscribed", "Consent they agreed to"],
      ...fans.map((f) => [f.email, f.name, f.phone, f.country, f.city, f.funnel, f.makesMusic ? "Yes" : "", f.joinedAt, f.unsubscribedAt ? "No (unsubscribed)" : "Yes", f.consent]),
    ],
    "fans",
  );
}
