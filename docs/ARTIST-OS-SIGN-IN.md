# Sign in from Artist OS

Hand-over for the Artist OS window (`sosa-portal`). The builder's side is built, on branch `artist-os-sign-in`. The Artist OS side is not.

An artist signed in to Artist OS clicks **Funnels**, and the builder opens with them signed in. The two apps keep separate databases until the merge.

## How it works

```
Artist OS: artist clicks Funnels (a plain link to /funnels)
  → /funnels checks who is signed in, makes a signed pass that lasts 60 seconds
  → 303 redirect to https://fans.jadenwakefield.com/auth/artist-os#pass=…
Builder: the page takes the pass out of the address and posts it to its own server
  → the server checks it, uses it up, finds or makes the account, signs them in
  → Your funnels
```

**The pass goes after a `#`, never after a `?`.** Browsers don't send the part after `#` to a server, so the pass stays out of the builder's request logs. The builder ignores `?pass=`.

## The pass

A JWT signed with **HS256**, using the shared secret as plain text (UTF-8 bytes, not decoded from base64 or hex).

| Field | Value |
|---|---|
| `iss` | `"artist-os"` |
| `aud` | `"funnel-builder"` |
| `sub` | the Artist OS user id (`auth.users.id`, a uuid). Never anything else: accounts are matched on it |
| `jti` | a new random uuid for every pass (`crypto.randomUUID()`) |
| `iat` | now, in whole seconds |
| `exp` | `iat + 60`. A longer life is refused |
| `email` | the artist's email in Artist OS |
| `email_verified` | `true` only if Artist OS has confirmed the email. It must be a real boolean |
| `name` | optional: the artist's name. Only used to label a new account |
| `menu` | optional: Artist OS's own menu, so both apps have the same one. `readMenu` in `src/lib/artist-os/menu.ts` says what's allowed; `src/lib/funnels-menu.ts` in Artist OS makes it. Without it the builder shows its own menu |

`&to=inbox` after the pass opens that page instead. Only the words in `src/lib/artist-os/places.ts` work, never an address.

## One Sign out (1 Jan)

Signing out of either app goes past the other, so one press does both. Each uses a 60-second pass with the same secret that can only sign out, and only the artist it names:

| Pressed in | Goes to | `iss` / `aud` |
|---|---|---|
| Artist OS | `/auth/artist-os/out?pass=…` here, then Artist OS's `/login` | `artist-os` / `funnel-builder-out`, with `home` |
| Funnels | `/auth/sign-out?pass=…` in Artist OS, then its `/login` | `funnel-builder` / `artist-os-out` |

If only the builder's sign-in runs out, `src/proxy.ts` sends them past Artist OS's `/funnels` for a fresh pass.

`ARTIST_OS_URL` (optional, not secret): with it set, the builder's sign-in page sends artists to Artist OS first. The emailed link is still there underneath. `thefrontrow.fans` with nothing after it goes there too.

The two servers' clocks may differ by up to 5 seconds.

## What Artist OS needs to build

### 1. Settings (server only, never `NEXT_PUBLIC_`)

| App | Setting | Value |
|---|---|---|
| Both | `ARTIST_OS_SIGN_IN_SECRET` | the shared secret, the same in both, 32 characters or more |
| Artist OS | `FUNNEL_BUILDER_URL` | `https://fans.jadenwakefield.com` (locally `http://localhost:3100`) |

With no secret (or a short one), the feature is off in the builder. Artist OS should do the same: hide the button and answer 404. Add both names to `.env.example` and `check:prod`. Use a different secret on this computer from the one online.

### 2. The pass maker: `src/lib/funnel-builder-pass.ts`

Needs `npm install jose`.

```ts
import { SignJWT } from "jose";

// docs/ARTIST-OS-SIGN-IN.md in the funnel-builder repo has the format.
type Env = Record<string, string | undefined>;

// Where Funnels goes, or null when the feature is off.
export function funnelBuilder(env: Env = process.env): { origin: string; secret: Uint8Array } | null {
  const secret = (env.ARTIST_OS_SIGN_IN_SECRET ?? "").trim();
  if (secret.length < 32) return null;
  try {
    const url = new URL(env.FUNNEL_BUILDER_URL ?? "");
    if (url.protocol !== "https:" && url.hostname !== "localhost") return null;
    return { origin: url.origin, secret: new TextEncoder().encode(secret) };
  } catch {
    return null;
  }
}

export function makeBuilderPass(artist: { id: string; email: string; emailConfirmed: boolean; name: string | null }, secret: Uint8Array): Promise<string> {
  const now = Math.floor(Date.now() / 1000);
  return new SignJWT({ email: artist.email, email_verified: artist.emailConfirmed, ...(artist.name ? { name: artist.name } : {}) })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuer("artist-os")
    .setAudience("funnel-builder")
    .setSubject(artist.id)
    .setJti(crypto.randomUUID())
    .setIssuedAt(now)
    .setExpirationTime(now + 60)
    .sign(secret);
}
```

### 3. The route: `src/app/funnels/route.ts`

```ts
import { NextResponse } from "next/server";
import { funnelBuilder, makeBuilderPass } from "@/lib/funnel-builder-pass";
import { createClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

const noStore = { "Cache-Control": "no-store" };

export async function GET(request: Request) {
  const builder = funnelBuilder();
  if (!builder) return new Response("Not found", { status: 404, headers: noStore });

  // Never make a pass for a page the browser is only loading ahead.
  const h = request.headers;
  if (h.has("next-router-prefetch") || (h.get("sec-purpose") ?? h.get("purpose") ?? "").includes("prefetch")) {
    return new Response(null, { status: 204, headers: noStore });
  }

  // Check here too, not only in the proxy. getUser() asks Supabase, so the
  // email and whether it's confirmed are current. Don't use getSession().
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user?.email) return NextResponse.redirect(new URL("/login", request.url), 303);

  const { data: profile } = await supabase.from("profiles").select("role, artist_name").eq("user_id", user.id).maybeSingle();
  if (profile?.role !== "artist") return NextResponse.redirect(new URL("/", request.url), 303);

  const pass = await makeBuilderPass(
    { id: user.id, email: user.email, emailConfirmed: !!user.email_confirmed_at, name: profile.artist_name },
    builder.secret,
  );
  // Never log the pass or this address.
  return new Response(null, { status: 303, headers: { ...noStore, Location: `${builder.origin}/auth/artist-os#pass=${pass}` } });
}
```

Leave `/funnels` out of `PUBLIC_PATHS`. This route is an example written from reading the Artist OS code. It hasn't been run there.

### 4. The Funnels button

What it does: opens `/funnels` in a new tab, which lands on Your funnels in the builder.

- **It must be a plain `<a href="/funnels">`.** Don't use Next's `<Link>`: it loads pages ahead, and each load would make a pass. Don't use a form or a server action either: `form-action 'self'` in `next.config.ts` can block the redirect to the builder.
- Suggested item in `src/lib/nav.ts`, in the Audience group: `{ href: "/funnels", label: "Funnels", icon: "funnels", external: true }`. Add `"funnels"` to `NavIcon` and to `ICONS` in `app-shell.tsx`.
- With `external: true`, the More drawer already uses a plain `<a target="_blank">`, and the command menu uses `window.open`. Both are fine.
- **`SideLink` in `app-shell.tsx` always uses `<Link>`.** It needs the same `external` branch as the More drawer.
- Artists only, and only when `funnelBuilder()` isn't null. Work that out on the server and pass a yes or no down, the way `communityUrl` is.

### 5. Try it on this computer

1. Put the same made-up secret in both `.env.local` files, and set `FUNNEL_BUILDER_URL=http://localhost:3100` in Artist OS.
2. In the builder, run `npm run db:start`, then `npm run dev -- --port 3100`.
3. Sign in to Artist OS and click Funnels.

The builder also has a stand-in for Artist OS: `npm run fake:artist-os`, then http://localhost:3200. It has links for the main cases below.

## What the builder does with a pass

| Case | What happens |
|---|---|
| This Artist OS id is already linked | Opens that account, even if the email has changed. The builder account keeps its own email |
| First time, email confirmed, a builder account has that email | Links that account and opens it. Its funnels and fans don't change |
| First time, email confirmed, no builder account | Makes one |
| First time, email not confirmed | Stops and asks them to confirm it in Artist OS |
| The email belongs to a different builder account | Stops. Nothing is changed or joined |
| Someone else is signed in to the builder in that browser | Asks before switching. The pass isn't used until they say yes, and still ends after 60 seconds |
| Expired, already used, changed, or for another app | A plain message, with a link to sign in by email |

**Confirmed emails:** `artist:create` marks the email as confirmed without the artist proving it's theirs. The builder trusts that, so a wrong email there could open someone else's builder account. Check the spelling.

**Changing emails:** Artist OS has no way for artists to change their email today. If that's added, the new email should only count once it's confirmed (Supabase's default).

## Fan counts

Artist OS asks the builder how many fans an artist has, for the room on its Dashboard and for release results. Counts only: no name or email leaves the builder this way, and nothing is changed.

```
POST /api/artist-os/fans
Authorization: Bearer <pass>
{ "tz": "Australia/Sydney" }
```

**Its own pass.** Made the same way as the sign-in pass, but `aud` is `"funnel-builder-fans"` and it holds no email or name. Each kind is refused where the other belongs. This one can be used again inside its 60 seconds, because it only reads. Whose fans comes from `sub` in the pass, never from the request.

| Answer | Meaning |
|---|---|
| `{ "linked": false }` | They've never opened Funnels from Artist OS. Not the same as no fans |
| `{ "linked": true, "reachable": 42, "joined": { "2027-01-01": 3 } }` | `reachable`: can be emailed now (not unsubscribed, and the address works). `joined`: of those, how many joined on each of the artist's own days, for the last 400 days |
| 400, 401, 404, 503 | A time zone that isn't one, a pass that's refused, the feature is off, or the list couldn't be read. Artist OS keeps its last count. A failed read is never sent as 0 |

Uploaded lists, and fans from Kit with no join date, are in `reachable` but not in `joined`: they aren't new. Kit fans with a join date count on that day.

## Sign-ups

Artist OS shows an artist their own sign-ups on its Fans page. It reads them from here each time and keeps none of them.

```
POST /api/artist-os/sign-ups
Authorization: Bearer <pass>
{ "q": "mia", "page": 0 }
```

**Its own pass**, with `aud` `"funnel-builder-list"`, so a pass for counting can't read names. Whose list comes from `sub`, never from the request. Artist OS only asks for the artist who is signed in: a coach gets nothing.

It answers with 50 at a time, newest first: `{ "linked": true, "total": 120, "fans": [{ "id", "name", "email", "city", "country", "from", "at", "brought" }] }`. The people are the same ones the count counts. `email` is only filled in when there's no name to show. `country` is a name, from what they picked, or else their mobile or town. `brought` means the artist added them from a list, so `at` isn't the day they joined. The other answers are the same as for counts.

## Where things are in the builder

- `src/app/auth/artist-os/page.tsx`: reads the pass, asks before switching, shows messages.
- `src/app/auth/artist-os/enter/route.ts`: the only address the pass is posted to.
- `src/lib/artist-os/pass.ts`: checks the pass. `enter.ts`: finds the account and signs in.
- `src/app/api/artist-os/fans/route.ts` and `src/lib/artist-os/fans.ts`: fan counts.
- `src/lib/artist-os/access.ts`: **where the paid subscription check goes later.** It says yes to everyone for now.
- `supabase/migrations/0008_artist_os_sign_in.sql`: `artist_os_links`, `artist_os_used_passes` and `claim_artist_os_pass()`. RLS is on and browsers have no access. Used ids are cleared an hour after they expire, whenever a new pass arrives.
- `npm run test:artist-os`: the tests, against the local database only.

At the merge, `artist_os_links` is the map from builder accounts to Artist OS artists. Everything else here can be deleted.

## Putting it online

Do these in order. Artists see no change until the Artist OS side is live too.

1. **Check your emails match.** Compare your email in Artist OS (Supabase > Authentication > Users) with your email in the builder's Supabase project. If they differ, do "Linking by hand" below after step 3 and before you click Funnels.
2. ~~In the builder's Supabase project, check that **Confirm email** is on.~~ Checked 23 Dec: it's on. Keep it on.
3. ~~Run `0008_artist_os_sign_in.sql` on the builder's online database.~~ Done 23 Dec.
4. Merge the builder's pull request. Netlify deploys it, with the feature still off.
5. Build the Artist OS side (above) and put it online.
6. Make the secret (below). Paste it into Netlify for the builder and into the Artist OS host, with `FUNNEL_BUILDER_URL`, then redeploy both.
7. Click Funnels as yourself first. Check your funnel and fans are there.

**Making the secret.** Run this in PowerShell. It puts a new secret on your clipboard and shows nothing:

```powershell
$b = New-Object byte[] 32; [Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($b); [Convert]::ToBase64String($b) | Set-Clipboard
```

Paste it into both hosts, then copy something else to clear it. Never put it in a chat, an email or git.

**Changing the secret later.** Change it in both places and redeploy both. Funnels won't work in between, but the email sign-in link will, and nobody is signed out.

**Turning it off.** Clear `ARTIST_OS_SIGN_IN_SECRET` in the builder and redeploy. Links are kept.

### Linking by hand

For an artist whose two emails differ. In the builder's Supabase SQL editor, with their Artist OS user id and their builder email filled in:

```sql
insert into public.artist_os_links (user_id, artist_os_user_id)
select id, 'ARTIST-OS-USER-ID' from auth.users where email = 'builder-email@example.com'
returning user_id;
```

It should return one row. If they already clicked Funnels and got a new, empty account, check it really is empty, then remove its link first:

```sql
delete from public.artist_os_links where artist_os_user_id = 'ARTIST-OS-USER-ID';
```

If their Artist OS email also has a builder account of its own, Funnels will stop with the "different account" message. That account's email has to change, or the account has to go, before it works.

## Known limits

- Supabase allows about 30 of these sign-ins per 5 minutes from one server address by default. Raise the token verification limit in the builder's Supabase auth settings if a lot of artists start at once.
- An artist could send someone else their own fresh link, which would sign that person in to the sender's account. It only works for 60 seconds and only an Artist OS artist can make one. If someone is already signed in to the builder, they're asked first.
- Signing out of Artist OS doesn't sign the artist out of the builder.
