# Fan paths

What a fan says and does decides what they get next. Decided 26 Dec 2026 (Jaden):
a backstage pass, a short survey straight after joining, emails that depend on the
answers, listening parties, applications for a custom song or private show, and AI
that rewrites a new funnel's words for the artist. No memberships: they ask too
much of an artist who is just starting. Artists sell direct instead: merch, albums,
custom songs, features and experiences.

## The backstage pass

A ready-made funnel in New funnel: **Join**, **Questions**, **Backstage**.

- Backstage shows the fan's pass with their name, the artist's story, three songs
  each with its story, and one invitation at the end. Nothing is for sale before that.
- **Only for people who've joined** (a switch on the pass block, on by default):
  everyone else sees the pass, the words "What people who haven't joined see" and a
  button to the sign-up form. It hides everything under the pass, except a form.
- It is a curtain, not a lock. The words are still in the page's code, so never put
  anything secret there. For a song people must join to get, use a song page.
- A fan who opens it from one of our emails is recognised, on any device. "Not
  Mia?" on the pass clears that fan from the device and starts the page again.

## Questions straight after joining

The **Survey** block puts any survey on a funnel page. The backstage one asks four
things, first whether they love music or make it too. A fan can skip the questions.
Anyone who does is asked once more, by one email.

## Emails by answer

Each email after the first in a sequence, and any one-off email, has **Who gets
it**: everyone, or fans who gave certain answers, with or without those who haven't
answered. The rules live in `email_fits`:

- A fan who doesn't match an email skips it, and its wait too.
- An email whose button leads to a survey they've answered, or a party they've
  saved a spot for, is skipped as well. So asking stops once they've done it.
- Answering later changes what's next straight away. A fan who had finished carries
  on if there's now an email just for them.
- **See it as** on the Emails screen shows what one kind of fan gets, and when.

## Listening parties

`/parties`, or the Listening party starter, which makes the party too. The stream
is the artist's own YouTube, Zoom or similar. We only send people there.

- Fans save a spot on a page with the **Listening party** block, or with one press
  from an email (`/e/{id}`). Times show in the fan's own time zone.
- Emails, only to people with a spot: when they save it, a day before, an hour
  before. Someone who saves a spot after a reminder was due doesn't get that one. If the
  artist moves the time, the reminders go again for the new time.
- The watch link stays on the server until 10 minutes before the start, and only
  people on the list get it. Pressing it marks them as having come.
- Afterwards the artist pastes a replay link and presses send. It goes to those
  who saved a spot and didn't come, after asking "Email it to 1 fan?".

Reminders run with the email queue, every 5 minutes (`queueReminders`).

## Applications

An application is a survey with a price (`purpose = 'application'`). The Custom song
and Private show starters each make one: five questions, starting price shown first.

The artist reads them in the survey's answers and says yes or no. Either way the
fan gets an email the artist can change first. A yes needs a booking link, or
the next step in the email's words. An answer is given once, and after that the fan
can't change their application.

## AI that writes it for the artist

In New funnel, after picking a starter, the artist can say a bit about themself and
have the words rewritten. Or they can use the usual words and skip it.

- **Off until `ANTHROPIC_API_KEY` is set.** The model is `claude-opus-5-6` unless
  `AI_MODEL` says otherwise. Each artist gets 30 goes in 30 days
  (`AI_MONTHLY_LIMIT`).
- It is sent what the artist typed and the starter's own words. Never fans, email
  addresses, links or prices.
- It is told to use only what the artist said. What it can't know stays as a gap
  like `{What was going on when you wrote it?}`, and a page or email with a gap
  can't go live. The artist reads it all before publishing.
- What comes back is checked slot by slot (`src/lib/ai/words.ts`). Anything that
  fails keeps our usual words, so a bad answer can't break a page.

**Not yet tried with the real AI**, only with the pretend one. Read a few results
with a real key before opening it to artists.

## Trying it on this computer

- `npm run fake:claude` is a pretend AI. Put `ANTHROPIC_BASE_URL=http://127.0.0.1:3400`
  and `ANTHROPIC_API_KEY=pretend` in `.env.local` while using it, then take them out.
- To see reminders, move the party's `starts_at` (and the fan's `saved_at` back) in
  the local database, then `curl -X POST http://localhost:3100/api/email/run`.
- Checks: `npm run test:checks` and `npm run test:paths`.

## Where things are

- `supabase/migrations/0018_fan_paths.sql`. Needs 0016. Both are safe to run before
  the code goes live, and must be run first.
- `src/editor/starters.ts` and `extras.ts`: the starters, with their emails,
  survey or party. `src/app/new/actions.ts` makes them.
- `src/blocks/{pass,survey,party}`: the blocks. `src/runtime/context.tsx`: who the
  fan is, and what a page shows them.
- `src/lib/events/`, `src/app/parties/`, `src/app/e/`: listening parties.
- `src/lib/ai/`: the AI.
