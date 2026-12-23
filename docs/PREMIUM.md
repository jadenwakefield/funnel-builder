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
