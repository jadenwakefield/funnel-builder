# Premium features (started 23 Dec)

What was added on the `premium-*` branches, and why. Each branch builds on the one before, so merge them in order.

## 1. Check before going live (`premium-1-publish-check`)

- **"3 to fix" / "Ready"** in the editor's top bar, checked as the artist edits. It opens a list; pressing a line jumps to that block.
- **Fixes** are things a fan would hit: buttons that go nowhere, empty or wrong song and video links, unlocks that can never open, forms nothing opens, countdowns with no date or a past one, empty pages, words left from the example.
- **Tips** work but could be better: pages nothing leads to, no email form, no share picture, no "unsubscribe" in the consent text.
- **Publish** goes straight through when there's nothing to fix. Otherwise it shows the list first, with "Publish anyway".
- **"You're live"** shows the link to copy, and "See it as a fan" (opens with `?fresh`, so it isn't counted in the stats).
- Code: `src/lib/checks.ts` (pure), `src/editor/PublishDialog.tsx`. Tests: `npm run test:checks`.
- Adding a block? Add its rule to `checkFunnel` if it can be left unfinished.

## 2. New blocks (`premium-2-blocks`)

- **Links**: paste any link and it's named for you (Spotify, Apple Music, Instagram and so on). `src/lib/services.ts`.
- **Tour dates**: soonest first; each show drops off by itself the day after. `src/lib/shows.ts`.
- **Fan quotes**: one shows big, several swipe on a phone. The example is empty on purpose: never ship made-up quotes.
- **Questions**: open when tapped.
- **Button bar**: a button that stays at the bottom of the screen. It hides while its form or target is on screen.
- **List fields** (`kind: "list"` in `src/blocks/types.ts`): rows the artist adds, moves and removes. Read them with `items()` from `src/blocks/shared.tsx`.
- **Overlay** (`src/runtime/Overlay.tsx`): anything pinned to the screen is drawn straight under `<body>`. The pop-up form, "unlocked" note and button bar use it.
- A button set to "Open an email form" now also works when the form is on the page or inside the Reward card: it scrolls to it.
- Photos kept with the builder (`/media/...`) now show in the Image, Section and Offer blocks too.
- Tests: `npm run test:checks`.

## 3. Starters (`premium-3-starters`)

- **/new**: pick what the funnel is for (music video, new song, coming soon, all your links, tour, merch drop, join the list, blank), add your name, title, link and photo, and watch the real page fill in beside it. Everything is optional.
- The artist name and look start from the funnel worked on last.
- `src/editor/starters.ts` holds them. Each has gaps like `{artist}`; `fillStarter` fills them. Keep the words true for any artist: no made-up deadlines, prices, reviews or promises. The old example had "Only this week" over a 15-minute timer; that's gone.
- **Countdown dates** are now saved with the artist's time zone. The artist picks "Ends at the same moment" or "Ends at that time on their clock" (songs come out at midnight in each country). Dates saved before this have no zone and still end on the fan's own clock, as they always did, until the date is picked again. `src/lib/moment.ts`.
- New countdowns start as a fixed date. The per-fan timer is still there, with a tip to only use it for offers that really end.
- A Hero with no photo glows in the brand colour, and its text shadow now suits light looks.

## 4. Where fans come from, and where they stop (`premium-4-stats`)

The stats page now opens one funnel in depth: visitors a day, how far people
get (visited, played, unlocked, opened the form, joined), the biggest drop with
a tip, where they came from, what they press, and links to share.

- **Needs database update 0009** (`supabase/migrations/0009_fan_sources.sql`).
  Applied on this computer only. It only adds things, so the code can go online
  before or after it. Before it runs, visits are still counted as they are today
  and the new parts of the stats page are empty.
- **Source**, in this order: the artist's own tag (`?from=qr&campaign=sydney show`,
  or the usual `utm_source` and `utm_campaign`), the app the page is open in,
  then the name of the site that linked here. It is set when a visit starts and
  stays for the whole visit. Code: `src/lib/analytics/source.ts`.
- **Privacy**: never the full address a fan came from, no IP address, no cookies
  on fans. "Joined" is saved against a random visitor number, never the fan.
- **What fans do** goes through `track` (`src/runtime/useTrackView.ts`), called by
  `LiveRuntime` only. A new block that has a button calls `rt.click(block.id, label)`
  and shows up under "What they press" by itself.
- **Two sign-up numbers.** "Sign-ups" at the top counts new fans on the list.
  "Joined" counts people who sent the form, so a fan who was already on the list
  is in the second and not the first.
- The artist's time zone is kept in a `tz` cookie on the builder, so "today" is
  their today.
- QR codes are drawn by `uqr` (small, MIT, no other packages).

## 5. Versions (`premium-5-versions`)

- Every publish has always kept a full copy (`funnel_versions`). The clock button
  in the editor's top bar now shows the last 20: when, what changed, how it looked
  on a phone, and "Bring this version back".
- Bringing one back replaces the **draft** only. Undo reverses it, and fans see
  nothing until the artist publishes. The funnel keeps its web address.
- "Not live yet" lists what's changed since the last publish. The Publish button
  says "Published" when there's nothing new.
- "Start again" can now be undone too.
- What changed is worked out in `src/lib/versions.ts` (pure, tested with
  `npm run test:checks`). No database changes.

## 6. A/B tests (`premium-6-ab-test`)

- Pick a block, press **Test a second version**, change the words, photo, video or
  button. Once published, half the fans see each version. One test at a time in a
  funnel, so it's always clear what made the difference.
- A fan stays on the version they first saw (kept in their own browser, no cookie).
  The server picks for new fans, so there's no flash of the other version. For a
  returning fan the page waits blank until theirs is in place (`holdScript`).
- **Stats** shows both versions: how many saw each and how many joined (or pressed
  a button, if the funnel has no form). It names a winner only after 7 days, 100
  fans on each side, 10 results, and at 99% sure. Before that it says it's too early.
- Changing either version and publishing starts the count again (`settleTest`), so
  numbers from two different pages never mix.
- Forms: the consent line saved is the one from the version the fan saw. The gift
  is shared by both versions.
- Database update `0010_ab_tests.sql` (needs 0009). Before it runs online, tests
  still show to fans but nothing is counted, so run it first.
- Logic in `src/lib/abtest.ts`, tested with `npm run test:checks`.

## 7. Double tap on sign-in (`premium-7-sign-in-double-tap`)

- An older slip in the Artist OS sign-in: about 1 in 60 double taps on a first
  visit said "belongs to a different account". Nobody could get in wrongly; only
  the message was wrong. Database update `0011_sign_in_double_tap.sql` fixes it.

## 8. Review (`premium-8-review`)

- "Before you go live" now gives a tip when a form promises something ("Send it to
  me", or a Reward card) but no gift link is set.
- A new funnel remembers the artist's name even if the last one was a links page.
- A/B tests: the page waits for a returning fan's version without a React warning.

## 9. Your fans (`premium-9-fans`)

- Every fan is loaded. The page and the spreadsheet used to stop at 1,000
  without saying so.
- Search by name, email, mobile, city or funnel, and see how many fans are in
  each city (from forms that ask for one).
- If the fans can't be loaded, the page and the download say so. They never show
  or save a short list as if it were everyone.

## 10. Meta Pixel (`premium-10-pixel`)

- Each funnel can have its artist's own Meta Pixel (funnel settings, "Facebook and
  Instagram ads"). Paste the number or Meta's whole code.
- Meta is told about visits (PageView) and sign-ups (Lead). The fan's name, email
  and mobile are never passed to it by the funnel.
- Saved with the look (`theme.pixelId`), so no database change. A wrong number is
  caught in "Before you go live".
- Not in the artist's preview.

## 11. Fans share it (`premium-11-share`)

- Any button can open the phone's share menu ("Let fans share this with a
  friend"). Where there's no share menu, it copies the link and says so.
- Friends start at the funnel's first page. The link ends in `?from=friend`, so
  the stats count them as "Shared by a fan".
- New funnels made from a starter have "Send it to a friend" on their "You're in" page.

## 12. Faster first look (`premium-12-speed`)

- The Hero's photo is marked as urgent, so phones fetch it before anything less
  important. A fan's page is about 169 kB of code (compressed), nearly all of it
  the framework.
