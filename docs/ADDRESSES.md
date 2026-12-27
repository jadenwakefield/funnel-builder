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

1. They type `fans.mia.com`. A main domain (`mia.com`) is refused, so their website is never touched.
2. Settings shows **one** record: `CNAME fans → {their code}.{DOMAIN_TARGET}`. The code is theirs alone, so nobody can claim an address they don't control.
3. **Check it now** looks for the record, adds the address to the Vercel project (Vercel makes the padlock), and tests that it opens. Only then do their links change.
4. Every 10 minutes or so the timer (`/api/email/run`) looks again. After two misses in a row, their links go back to the shared address until the record is back. A failed lookup counts as nothing.

Disconnecting takes it off Vercel too. If an address was used on another Vercel account, Vercel wants one more TXT record, and Settings shows it.

Not yet: emails sent **from** an artist's own domain. Emails still come from the builder's address.

## The privacy page

Every live page has a small Privacy link at the bottom. The first artist's goes to their own site's `/privacy`. Everyone else's is written by `src/fan/PrivacyPage.tsx`. **If the builder starts keeping or sending something new, or changes hosting (it names Netlify), change that page too.**

## Putting it online

1. **Run migration 0020 first**, then merge. The code online today works with 0020, and the new code works without it, so nothing breaks in between.
2. That alone changes nothing for the first artist, apart from the Privacy link.
3. Shared address: buy the domain, point it at the builder, set `NEXT_PUBLIC_LINKS_URL`, deploy again. **Do this before giving it to other artists,** so they never share a link that starts with `fans.jadenwakefield.com`. (Those would keep working.)
4. Own addresses need the builder on **Vercel** (Netlify only takes a limited number). Then set `DOMAIN_TARGET` and the three `VERCEL_DOMAINS_` settings, and add one wildcard record: `CNAME *.connect.{shared domain}` to the value Vercel gives. Until all of that is there, Settings says it isn't switched on.
5. When the builder's own address changes, put the old one in `BUILDER_HOSTS`, so `fans.jadenwakefield.com` and links already in emails keep working.

**Not proven until it's live:** a real domain going through Vercel. The steps are tested against pretend answers from Vercel. Try it first with a domain you own.

Unlock pages, surveys, parties and unsubscribe links (`/unlock`, `/s`, `/e`, `/u`) still use the builder's own address.

## Tests

- `npm run test:checks`: addresses, DNS answers, what we ask Vercel.
- `npm run test:addresses`: the database side (local only). With `TEST_URL` set to a running copy, plus `NEXT_PUBLIC_LINKS_URL` and `NEXT_PUBLIC_SITE_URL`, it opens the pages at each kind of address too.
