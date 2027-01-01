import { enterFromArtistOs, type EnterResult } from "@/lib/artist-os/enter";
import { keepMenu } from "@/lib/artist-os/joined";
import { passSecret, readPass } from "@/lib/artist-os/pass";
import { APP_URL } from "@/lib/site";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

// /auth/artist-os posts the pass here (docs/ARTIST-OS-SIGN-IN.md). It is a
// POST with the pass in the body, so the pass never appears in an address or
// a request log.

const answer = (result: EnterResult & { light?: boolean }, status = 200) => Response.json(result, { status, headers: { "Cache-Control": "no-store" } });

// Only our own page may post here.
function fromOurPage(request: Request): boolean {
  const origin = request.headers.get("origin");
  if (!origin) return false;
  try {
    const from = new URL(origin);
    return from.host === request.headers.get("host") || (!!APP_URL && from.origin === new URL(APP_URL).origin);
  } catch {
    return false;
  }
}

export async function POST(request: Request) {
  const secret = passSecret(process.env.ARTIST_OS_SIGN_IN_SECRET);
  if (!secret) return answer({ status: "stop", reason: "off" }, 404);
  if (!fromOurPage(request)) return answer({ status: "stop", reason: "bad" }, 403);

  const body = (await request.json().catch(() => null)) as { pass?: unknown; switch?: unknown } | null;
  const token = typeof body?.pass === "string" ? body.pass : "";
  if (!token || token.length > 4096) return answer({ status: "stop", reason: "bad" }, 400);

  try {
    const read = await readPass(token, secret); // before it's used up; enterFromArtistOs checks it again
    const result = await enterFromArtistOs({
      token,
      secret,
      admin: createAdminClient(),
      session: await createClient(),
      switchOk: body?.switch === true,
      log: (step, code) => console.error(`artist-os sign-in: ${step}${code ? ` (${code})` : ""}`),
    });
    if (result.status !== "ok" || !("pass" in read) || !read.pass.menu) return answer(result);
    await keepMenu(read.pass.menu, read.pass.artistOsUserId);
    return answer({ ...result, light: read.pass.menu.light });
  } catch {
    // Not the error itself: it could hold details of the request.
    console.error("artist-os sign-in: unexpected error");
    return answer({ status: "stop", reason: "error" }, 500);
  }
}
