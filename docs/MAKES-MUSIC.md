# "I make music too"

A tick box any email form can show. It's off until the artist turns on **Ask if they make music** in the form's settings. The words beside it can be changed there. Whatever they say, a tick means the fan makes music. Built 30 Dec 2026 (migration `0023_makes_music.sql`).

## What happens when a fan ticks it

- They join as normal and get the same emails as everyone else.
- They're marked **Makes music** on the Fans list, which has a button to show only them. The spreadsheet has a column for it.
- Stats shows how many of a funnel's sign-ups make music.
- The Telegram alert says "Makes music too 🎤". A fan who was already on the list sets off an alert the first time they tick it.
- If Notion is set up, they're added to the artist's prospects list.

Ticking it marks them for good. Leaving it empty on a later form doesn't undo it.

## Notion

This is for one artist, set in Netlify. It isn't a feature for everyone. Each new person gets:

| Column | Value |
|---|---|
| Name | First name, or their email if they didn't give one |
| Email | Their email |
| Source | Fan funnel |
| Status | Not contacted |
| Warmth | Warm |
| Next Step | Ask about their music in the DM |
| Notes | Which funnel, the date, where that visit came from, and their city if they gave it |

- Someone whose email is in there already keeps their row as it is. A note is added inside their page.
- Someone who's in there without an email can't be matched, so they'd get a second row.
- If Notion doesn't answer, it tries again every 5 minutes. Problems are in Netlify's logs under `"scope":"notion"`.
- Renaming one of those columns in Notion stops new rows until `src/lib/notion/prospects.ts` matches.

These fans agreed to emails about the music. A personal message is fine, but don't add them to a coaching email list unless they ask.

### Setting it up

1. In Notion's developer page (https://app.notion.com/developers/connections), make an internal connection that can read, insert and update content.
2. Open the prospects database, then ••• > Connections, and add it.
3. In Netlify, add `NOTION_TOKEN` (the connection's secret, never in the code or a chat) and `NOTION_PROSPECTS` (`artist id:data source id`). Then deploy again.

Anyone who ticked the box before this is set up goes over once it is.

## Testing

`npm run test:checks`, `npm run test:alerts` and `npm run test:music` (start to finish; how to run it is at the top of `scripts/test-music.mjs`). With a database on this computer, nothing goes to the real Notion.
