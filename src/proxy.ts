import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { fanPath, HOST_ENV, visitOf } from "@/lib/hosts";
import { AT_ROOT } from "@/fan/at";
import { APP_URL } from "@/lib/site";
import { homeOf, MENU_COOKIE, openMenu } from "@/lib/artist-os/menu";
import { passSecret } from "@/lib/artist-os/pass";
import { wordFor } from "@/lib/artist-os/places";

// Runs before every page (Next 16 calls middleware "proxy"). On the address
// artists' links share, and on artists' own web addresses, it opens fan pages
// and nothing else (src/lib/hosts.ts). On the builder's own address it keeps
// the Supabase session fresh and sends signed-out visitors to /login.
// Public: sign-in, the magic-link callback, live funnels at /f/... and /a/..., fan
// sign-ups (/api/join), visit analytics (/api/track), unsubscribe links (/u/...),
// fan surveys (/s/...), listening parties (/e/...) and what a live page asks about its fan (/api/fan).
// /api/room: what happens in Side Stage (each request shows who it is: src/lib/room/visit.ts).
// /media: photos in public/media (any letter case, e.g. ".JPG").
// /api/stripe/connect-webhook: Stripe's calls (checked by signature instead).
// /api/telegram: what people write to the alerts bot (checked by Telegram's secret header).
// /api/artist-os: Artist OS's server reading an artist's fan counts (checked by its signed pass).
// /api/email: Resend reports, the sending timer and one-press unsubscribe (each checks its own key).
const PUBLIC_PATHS = ["/login", "/auth", "/f", "/a", "/u", "/s", "/e", "/api/join", "/api/fan", "/api/room", "/api/track", "/media", "/unlock", "/api/stripe/connect-webhook", "/api/telegram", "/api/email", "/api/artist-os"];

// thefrontrow.fans with nothing after it: artists looking for the way in.
const FRONT = homeOf(process.env.ARTIST_OS_URL?.trim().replace(/\/$/, "")) ?? APP_URL;

export async function proxy(request: NextRequest) {
  // Only this file may say a page was opened at an artist's address.
  request.headers.delete(AT_ROOT);
  const visit = visitOf(request.headers.get("host"), HOST_ENV);
  if (visit.kind !== "builder") {
    const to = fanPath(visit, request.nextUrl.pathname);
    if (to === "pass") return NextResponse.next({ request });
    if (!to) return FRONT && request.nextUrl.pathname === "/" ? NextResponse.redirect(FRONT) : new NextResponse("Not found", { status: 404 });
    const url = request.nextUrl.clone();
    url.pathname = to;
    request.headers.set(AT_ROOT, "1");
    return NextResponse.rewrite(url, { request });
  }

  let response = NextResponse.next({ request });

  const supabase = createServerClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet) {
        cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
        response = NextResponse.next({ request });
        cookiesToSet.forEach(({ name, value, options }) => response.cookies.set(name, value, options));
      },
    },
  });

  // Nothing between createServerClient and getUser (it refreshes the token).
  const {
    data: { user },
  } = await supabase.auth.getUser();

  const path = request.nextUrl.pathname;
  const isPublic = PUBLIC_PATHS.some((p) => path === p || path.startsWith(p + "/"));
  if (!user && !isPublic) {
    // They came in from Artist OS and this sign-in ran out first: go back past it
    // for a fresh pass. Signed out over there too, and it asks them to sign in.
    const from = request.method === "GET" ? await openMenu(request.cookies.get(MENU_COOKIE)?.value, passSecret(process.env.ARTIST_OS_SIGN_IN_SECRET)) : null;
    if (from) return NextResponse.redirect(`${from.menu.home}/funnels?to=${wordFor(path)}`);
    const url = request.nextUrl.clone();
    url.pathname = "/login";
    url.search = "";
    return NextResponse.redirect(url);
  }
  return response;
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|.*\.(?:svg|png|jpg|jpeg|gif|webp|ico)$).*)"],
};
