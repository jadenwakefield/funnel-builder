import { dayIn, fanCounts } from "@/lib/artist-os/fans";
import { passSecret, readFansPass } from "@/lib/artist-os/pass";
import { createAdminClient } from "@/lib/supabase/admin";

// POST /api/artist-os/fans   Artist OS's server asks how many fans an artist has
// (docs/ARTIST-OS-SIGN-IN.md, "Fan counts"). Read only, and counts only. Whose
// fans comes from the signed pass, never from anything else in the request.
// The pass is in a header, so it stays out of addresses and request logs.
// Never log it.

const say = (body: unknown, status = 200) => Response.json(body, { status, headers: { "Cache-Control": "no-store" } });

export async function POST(request: Request) {
  const secret = passSecret(process.env.ARTIST_OS_SIGN_IN_SECRET);
  if (!secret) return say({ error: "off" }, 404);

  const token = /^Bearer (\S{1,4096})$/.exec(request.headers.get("authorization") ?? "")?.[1];
  const artist = token ? await readFansPass(token, secret) : null;
  if (!artist) return say({ error: "refused" }, 401);

  const body = (await request.json().catch(() => null)) as { tz?: unknown } | null;
  const day = typeof body?.tz === "string" ? dayIn(body.tz) : null;
  if (!day) return say({ error: "time zone" }, 400);

  const admin = createAdminClient();
  if (!admin) return say({ error: "unavailable" }, 503);
  try {
    return say(await fanCounts(admin, artist, day));
  } catch (e) {
    console.error(`artist-os fans: ${e instanceof Error ? e.message : "unexpected error"}`); // a step and a code only
    return say({ error: "unavailable" }, 503);
  }
}
