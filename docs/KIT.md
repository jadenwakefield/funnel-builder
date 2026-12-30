# Kit: one list in two places

Keeps an artist's own Kit list and their Fans list the same. Built 30 Dec 2026 (migration `0022_kit_sync.sql`). It's off until an artist connects Kit in **Settings > Your fan list**, so nobody else is affected.

## What it does

| When | Then |
|---|---|
| Someone joins on a funnel, or is added by hand | They're added to Kit, with their first name |
| Someone signs up through a Kit form the artist picked | They're added to Fans, marked "Kit" |
| Someone unsubscribes on either side | They come off the other |
| Someone presses "spam" on an email from Kit | The builder stops emailing them too |

- It runs on the same 5-minute timer as emails (`/api/email/run`). Kit's own lists can be 5 minutes behind, so allow about 10 minutes.
- **Emails and first names** are shared. Mobiles and cities stay in the builder.
- Fans who come from Kit get no welcome email from the builder and set off no phone alert.
- The builder never changes a name Kit already has.

## Things to know

- **The artist picks the forms.** Kit can hold people who aren't fans. Jaden's homepage puts musicians on a separate form, and those shouldn't get fan emails.
- **Send each email from one place.** Both lists hold the same people, so sending the same news from Kit and the builder means fans get it twice.
- **Someone who unsubscribed in Kit, then joins on a funnel,** gets the builder's emails but stays off Kit. Kit only takes people back when they sign up through Kit themselves.
- **Removing a fan** in the builder doesn't touch Kit, and Kit doesn't bring them back. Disconnecting Kit forgets who was removed.
- **Disconnecting** deletes the key and leaves both lists as they are.
- The first sync sends up to 50 fans to Kit every 5 minutes, to stay inside Kit's limit of 120 requests a minute.

## How it works

- `kit_links`: one row per artist, with their key scrambled (`src/lib/kit/seal.ts`, AES-GCM, from the server's database key). Signed-in artists can read the status, never the key. If the server's database key changes, artists connect again.
- `kit_jobs`: fans who changed here and still need checking in Kit. A trigger fills it. A row goes once Kit agrees.
- `src/lib/kit/sync.ts`: one turn for one artist. Fans go out first, then new and departed people come in: what's new each time, and everyone once a day.
- A key is right for one artist's own account. If many artists use this, move to Kit's sign-in button (OAuth): Kit doesn't officially support keys for apps, see phase E in `SPEC.md`.

## Putting it live

1. Run database updates `0021` and `0022`. Both are safe with the code that's online now.
2. Merge. There are no new Netlify settings.
3. In Kit: Settings > Developer > Add API key, with "Everything except sending". Paste it in the builder's Settings, and pick the fan form.

**Not proven until it's live:** Kit's real answers. The tests use a pretend Kit written from its documentation.

## Testing

- `npm run test:checks` covers the rules on their own.
- `npm run test:kit` covers it start to finish. Run the builder with `KIT_API_URL=http://127.0.0.1:3500` first.
- With a database on this computer, the builder never talks to the real Kit.
