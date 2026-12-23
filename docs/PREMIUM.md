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
