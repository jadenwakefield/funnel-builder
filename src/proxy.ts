import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";

// Runs before every page (Next 16 calls middleware "proxy"). Keeps the
// Supabase session fresh and sends signed-out visitors to /login.
// Public: sign-in, the magic-link callback, live funnels at /f/..., fan
// sign-ups (/api/join), visit analytics (/api/track), unsubscribe links (/u/...),
// fan surveys (/s/...), listening parties (/e/...) and what a live page asks about its fan (/api/fan).
// /media: photos in public/media (any letter case, e.g. ".JPG").
// /api/stripe/connect-webhook: Stripe's calls (checked by signature instead).
// /api/telegram: what people write to the alerts bot (checked by Telegram's secret header).
// /api/email: Resend reports, the sending timer and one-press unsubscribe (each checks its own key).
const PUBLIC_PATHS = ["/login", "/auth", "/f", "/u", "/s", "/e", "/api/join", "/api/fan", "/api/track", "/media", "/unlock", "/api/stripe/connect-webhook", "/api/telegram", "/api/email"];

export async function proxy(request: NextRequest) {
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
