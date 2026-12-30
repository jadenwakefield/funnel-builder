# Artists' own links

Where each artist's pages are, and how an artist connects their own web address. Built 27 Dec 2026 (migration `0020_artist_addresses.sql`).

## Three kinds of link

| Who | Their links | Set by |
|---|---|---|
| The first artist (anyone who had a funnel before 0020) | `jadenwakefield.com/{funnel}`, exactly as before | `artist_links.on_site` |
| Every artist after that | `{shared address}/{artist}/{funnel}` | `NEXT_PUBLIC_LINKS_URL` |
| An artist who connects their own | `fans.mia.com/{funnel}` | Settings > Your links |

- Two artists can both have a funnel called `midnight`.
- The artist's link name comes from their artist name. They can change it in Settings. **Old names stay theirs and keep working.**
- Until there's a shared address, new artists' links are `{NEXT_PUBLIC_APP_URL}/a/{artist}/{funnel}`. Nobody new lands on the first artist's site.
- At the shared address and at artists' own addresses, only fan pages open. The builder and its other APIs don't (`src/lib/hosts.ts`, `src/proxy.ts`).

## An artist's own web address

1. They type their domain. `mia.com` becomes `fans.mia.com`, so their website is never touched. They can also type `music.mia.com`. The builder's Link panel and the window after publishing point here, until they've connected one.
2. Settings shows **one** record: `CNAME fans → {their code}.{DOMAIN_TARGET}`. The code is theirs alone, so nobody can claim an address they don't control.
3. **Check it now** looks for the record, adds the address to the Netlify project (`src/lib/domains/netlify.ts`; Netlify makes the padlock), and tests that it opens. Only then do their links change.
4. Every 10 minutes or so the timer (`/api/email/run`) looks again. After two misses in a row, their links go back to the shared address until the record is back. A failed lookup counts as nothing.

Disconnecting takes it off Netlify too. Netlify keeps one list for everybody and each save replaces all of it, so we always read it first, never save from a list we couldn't read, and the timer puts back any that dropped off. (On Vercel instead: if an address was used on another Vercel account, it wants one more TXT record, and Settings shows it.)

Not yet: emails sent **from** an artist's own domain. Emails still come from the builder's address.

## The privacy page

Every live page has a small Privacy link at the bottom. The first artist's goes to their own site's `/privacy`. Everyone else's is written by `src/fan/PrivacyPage.tsx`. **If the builder starts keeping or sending something new, or changes hosting (it names Netlify), change that page too.**

## Putting it online

1. **Run migration 0020 first**, then merge. The code online today works with 0020, and the new code works without it, so nothing breaks in between.
2. That alone changes nothing for the first artist, apart from the Privacy link.
3. Shared address: buy the domain, point it at the builder, set `NEXT_PUBLIC_LINKS_URL`, deploy again. **Do this before giving it to other artists,** so they never share a link that starts with `fans.jadenwakefield.com`. (Those would keep working.)
4. Artists' own domains, on **Netlify** (where the builder runs):
   - Where the shared domain's DNS is, add one wildcard record: `CNAME *.connect` to the builder's `.netlify.app` address.
   - In Netlify, set `DOMAIN_TARGET` to `connect.{shared domain}`, and `NETLIFY_DOMAINS_TOKEN` to a personal access token. **The token can change everything in the Netlify account**, so it goes in Netlify's settings and nowhere else. The project is found by itself (`SITE_ID`). Deploy again.
   - **Room for about 50 artists.** Netlify recommends 50 at most on one project, and people report a stop at 100. We stop at 95. Past 50, plan a move (Cloudflare for SaaS, or Vercel: set the three `VERCEL_DOMAINS_` settings instead).
   - Netlify advises adding fewer than 20 a week, because each one updates a shared certificate.
   - Until all of that is there, Settings says it isn't switched on.
5. When the builder's own address changes, put the old one in `BUILDER_HOSTS`, so `fans.jadenwakefield.com` and links already in emails keep working.

**Not proven until it's live:** a real domain going through Netlify, above all how fast its certificate (the padlock) arrives. The steps are tested against pretend answers. Try it first with a domain you own.

## Changing the shared address later

Launching on one address and moving to another is fine. Links already shared keep working:

1. Buy the new domain and point it at the builder. **Leave the old one pointing there too.**
2. Set `NEXT_PUBLIC_LINKS_URL` to the new one, and put the old one in `OLD_LINKS_HOSTS`. Deploy again. New links use the new address, and old links open the same pages.
3. **Leave `DOMAIN_TARGET` as it is.** Artists' own addresses point there, so changing it would make every one of them change their record.
4. Keep paying for the old domain. If it lapses, its links stop, and somebody else could buy it.

Unlock pages, surveys, parties and unsubscribe links (`/unlock`, `/s`, `/e`, `/u`) still use the builder's own address.

## Tests

- `npm run test:checks`: addresses, DNS answers, what we ask Netlify and Vercel.
- `npm run test:addresses`: the database side (local only). With `TEST_URL` set to a running copy, plus `NEXT_PUBLIC_LINKS_URL` and `NEXT_PUBLIC_SITE_URL`, it opens the pages at each kind of address too.
