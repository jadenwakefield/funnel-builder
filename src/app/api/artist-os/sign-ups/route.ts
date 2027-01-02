import { pageFor, searchFor, signUps } from "@/lib/artist-os/list";
import { passSecret, readListPass } from "@/lib/artist-os/pass";
import { createAdminClient } from "@/lib/supabase/admin";

// POST /api/artist-os/sign-ups   Artist OS's server asks for one page of an
// artist's sign-ups, to show that artist (docs/ARTIST-OS-SIGN-IN.md, "Sign-ups").
// Read only. Whose comes from the signed pass, never from anything else in the
// request. The search is in the body, so it stays out of addresses and logs.
// Never log the pass, the search or a fan.

const say = (body: unknown, status = 200) => Response.json(body, { status, headers: { "Cache-Control": "no-store" } });

export async function POST(request: Request) {
  const secret = passSecret(process.env.ARTIST_OS_SIGN_IN_SECRET);
  if (!secret) return say({ error: "off" }, 404);

  const token = /^Bearer (\S{1,4096})$/.exec(request.headers.get("authorization") ?? "")?.[1];
  const artist = token ? await readListPass(token, secret) : null;
  if (!artist) return say({ error: "refused" }, 401);

  const admin = createAdminClient();
  if (!admin) return say({ error: "unavailable" }, 503);
  const body = (await request.json().catch(() => null)) as { q?: unknown; page?: unknown } | null;
  try {
    return say(await signUps(admin, artist, searchFor(body?.q), pageFor(body?.page)));
  } catch (e) {
    console.error(`artist-os sign-ups: ${e instanceof Error ? e.message : "unexpected error"}`); // a step and a code only
    return say({ error: "unavailable" }, 503);
  }
}
