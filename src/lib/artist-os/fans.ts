import type { SupabaseClient } from "@supabase/supabase-js";

// How many fans an Artist OS artist has here (docs/ARTIST-OS-SIGN-IN.md, "Fan
// counts"). Numbers only: no name or email is ever read here. No Next imports,
// so the tests run this same code against the local database.

const DAYS_BACK = 400; // joins older than this aren't asked for
const PAGE = 1000; // the most rows Supabase gives at once

export type FanCounts =
  | { linked: false } // they've never opened Funnels from Artist OS
  | {
      linked: true;
      reachable: number; // can be emailed now: not unsubscribed, and the address works
      joined: Record<string, number>; // of those, how many joined each day ("2027-01-01", the artist's own day)
    };

type Row = { opted_in_at: string; created_at: string; source: string };

// Someone the artist brought in from a list (an upload, or Kit when Kit doesn't
// say when they joined) has the moment of bringing as both times. They fill the
// room but aren't new. If they leave and join again, the times differ.
export const brought = (r: Row) => (r.source === "import" || r.source === "kit") && r.opted_in_at === r.created_at;

// Formats a time as the artist's own day. Null if that's not a time zone.
export function dayIn(tz: string): ((at: string) => string) | null {
  try {
    const f = new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit" });
    return (at) => f.format(new Date(at));
  } catch {
    return null;
  }
}

// Throws if any read fails, so a failure is never taken for "no fans".
export async function fanCounts(admin: SupabaseClient, artistOsUserId: string, day: (at: string) => string): Promise<FanCounts> {
  const link = await admin.from("artist_os_links").select("user_id").eq("artist_os_user_id", artistOsUserId).maybeSingle();
  if (link.error) throw new Error(`link ${link.error.code}`);
  if (!link.data) return { linked: false };
  const artist = link.data.user_id as string;

  const since = new Date(Date.now() - DAYS_BACK * 86_400_000).toISOString();
  const page = (n: number) =>
    admin
      .from("fan_contacts")
      .select("opted_in_at, created_at, source", { count: "exact" })
      .eq("artist_id", artist)
      .is("unsubscribed_at", null)
      .eq("email_status", "ok")
      .gte("opted_in_at", since)
      // A big uploaded list needn't be read, only those of them who've joined something since.
      .or("source.neq.import,funnel_id.not.is.null,unlock_funnel_id.not.is.null")
      .order("opted_in_at")
      .order("id")
      .range(n * PAGE, (n + 1) * PAGE - 1);
  const everyone = admin.from("fan_contacts").select("id", { count: "exact", head: true }).eq("artist_id", artist).is("unsubscribed_at", null).eq("email_status", "ok");

  const [total, first] = await Promise.all([everyone, page(0)]);
  const rest = await Promise.all(Array.from({ length: Math.max(0, Math.ceil((first.count ?? 0) / PAGE) - 1) }, (_, i) => page(i + 1)));
  for (const r of [total, first, ...rest]) if (r.error) throw new Error(`fans ${r.error.code}`);
  if (total.count == null) throw new Error("fans no count");

  const joined: Record<string, number> = {};
  for (const r of [first, ...rest].flatMap((p) => (p.data ?? []) as Row[])) {
    if (brought(r)) continue;
    const d = day(r.opted_in_at);
    joined[d] = (joined[d] ?? 0) + 1;
  }
  return { linked: true, reachable: total.count, joined };
}
