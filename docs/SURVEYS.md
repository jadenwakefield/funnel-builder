# Fan surveys

An artist writes a few questions, emails them to their fans, and sees who said
what. There are no reminder emails, on purpose: one email, one ask.

A survey can also sit on a funnel page, decide which emails a fan gets, or be an
application with a price. All of that is in docs/FAN-PATHS.md.

## How it goes

1. **Surveys** (`/surveys`): start with six questions or from scratch.
2. **The editor** (`/surveys/{id}`): saves as you type. Six ways to answer: pick
   one, pick any, yes or no, their own words, their city, their birthday. An
   optional thank-you link shows once they've answered.
3. **Email it to your fans** writes a draft in Emails with a button to the
   survey. Nothing is sent until the artist sends it. A survey can also go on
   the button of any email, including one in a sequence.
4. **The fan** (`/s/{id}?m=...`) answers one question at a time, in the colours
   of the funnel they joined. They never type their name or email.
5. **Answers** (`/surveys/{id}/answers`): totals for each question, each fan's
   answers, a search, and a spreadsheet.

## How we know who answered

Every email we send has its own random id (`email_messages.id`). As it goes
out, `toOutgoing` in `src/lib/mail/run.ts` adds that id to any survey link in
it. The link never holds a name or address.

- The id can answer a survey and nothing else.
- Someone who is forwarded the email could answer as that fan. They can't see
  the fan's name, address or earlier answers.
- Test emails get `?test=1`, which shows the survey and saves nothing.
- A link with no id asks the fan to open it from their email.
- On a funnel page, the fan is known by the key their device got when they joined.
- Answering again replaces the first answers. Removing a fan removes theirs.
- A city they give is saved to the fan list too.

## Changing a survey that has answers

Each answer is saved with the words of the question as the fan saw it, so later
changes don't rewrite old answers. Closing a survey stops new answers and keeps
the old ones. Deleting it deletes the answers.

## Where things are

- `supabase/migrations/0016_fan_surveys.sql`: `surveys`, `survey_answers`,
  `survey_open` and `survey_answer`. It only adds things, so it is safe to run
  before the code goes live, and it must be run first.
- `src/lib/surveys/survey.ts`: the question types and every rule about them.
- Checks: `npm run test:checks` and `npm run test:surveys`.

## One-press questions

On a funnel page, a survey with a single pick-one or yes/no question (up to four
answers) shows as buttons. One press saves it and moves on. See the Song feedback
starter, and `docs/SPEC.md`, 27 Dec.
