import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { dropMenu } from "@/lib/artist-os/joined";
import { passSecret, readOutPass } from "@/lib/artist-os/pass";

// GET /auth/artist-os/out?pass=…   Sign out pressed in Artist OS. They're already
// signed out there and come past here, so one Sign out does both. The pass is
// signed and names the artist: it does nothing to anyone else signed in here.
export async function GET(request: Request) {
  const secret = passSecret(process.env.ARTIST_OS_SIGN_IN_SECRET);
  const pass = secret && (await readOutPass(new URL(request.url).searchParams.get("pass") ?? "", secret));
  const go = (to: string) => new Response(null, { status: 303, headers: { Location: to, "Cache-Control": "no-store", "Referrer-Policy": "no-referrer" } });
  if (!pass) return go("/login");

  const session = await createClient();
  const {
    data: { user },
  } = await session.auth.getUser();
  if (user) {
    const { data: link } = (await createAdminClient()?.from("artist_os_links").select("artist_os_user_id").eq("user_id", user.id).maybeSingle()) ?? { data: null };
    if (link?.artist_os_user_id === pass.artistOsUserId) {
      await session.auth.signOut();
      await dropMenu();
    }
  }
  return go(`${pass.home}/login`);
}
