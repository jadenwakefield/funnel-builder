# Fan emails

Decided 24 Dec 2026 (Jaden): email is built in and sent with Resend, so artists
need no email service of their own. Artists can upload their own list, and there
are no limits on how many emails they send or how often. Instead there's an
admin page (see who sends what, read it, leave feedback, pause someone) and an
automatic pause when one artist's results go bad.

## How it works

1. Something queues an email: a fan joins (`email_welcome`) or an artist presses
   Send (`send_email`). Each fan gets one row in `email_messages`.
2. The server claims up to 100 rows (`email_claim`), draws them (`mail/render.ts`)
   and hands them to Resend in one request (`mail/transport.ts`).
3. Resend reports back to `/api/email/webhook`. A dead address or a spam report
   means that fan is never emailed again (`email_event`).

The queue runs straight after something is added, and every 5 minutes from
`netlify/functions/email-queue.mjs` for anything left over.

**Nobody gets an email twice.** A batch has an id that Resend remembers for 24
hours. If the server stops part-way, the same batch goes again under the same id.

**Big sends go in steps.** 100, then up to 500, then 1,500, then 1,500 at a time,
at least 4 minutes apart. It isn't a limit: it means a bad list shows up after
100 emails and not after 5,000.

**The automatic pause.** Over 30 days (or since they were last restarted), an
artist is paused at 3 or more spam reports that are at least 1 in 1,000 emails,
or 5 or more dead addresses that are over 4 in 100. Everyone else keeps sending.

**The free plan's daily limit.** When Resend says the day's emails are used up,
the rest wait and go out the next day by themselves.

## Uploading a list

CSV or pasted addresses, read in the browser (`src/lib/import.ts`), then saved
500 at a time by `fan_import`. The artist must tick that these people agreed.
Left out: doubles, broken addresses, addresses whose domain can't get email
(`mail/domains.ts`), and anyone the file says has left. Existing fans keep what
they told us.

**Nobody comes back by being uploaded.** Removing a fan who unsubscribed, bounced
or pressed "spam" leaves a scrambled copy of their address in `fan_blocks`, so
uploading them again skips them. They come back only by joining from a page.

## The admin page

`/admin` lists every artist's sending, the ones to look at first on top. Open one
to read their emails, leave a note (they see it on their Emails page), pause them
or restart them. A restart also clears their old results, so they aren't paused
again for the same thing. When the automatic pause stops someone, every admin gets
an email.

Admins are rows in `app_admins`, by account id. To add one, sign in once, then in
the database: `insert into app_admins (user_id) select id from auth.users where
email = '...';`. Everyone else sees "not found".

## On this computer

With a local database, email only ever goes to the test inbox at
http://127.0.0.1:54324 (`MAILPIT_URL`), even if a Resend key is set. The timer
doesn't run here: `curl -X POST http://localhost:3100/api/email/run` does its job.

Checks: `npm run test:checks` (drawing, sending, signatures) and
`npm run test:email` (the queue, in the local database).

## Putting it online

Until these are set, nothing is queued or sent, and the pages say so.

1. Resend: make an account, add a web address to send from (a subdomain like
   `mail.example.com` keeps your main address's reputation separate) and add the
   records it shows to that address's DNS.
2. Netlify environment variables, never in the code:
   - `RESEND_API_KEY`: a key with sending access only.
   - `EMAIL_FROM`: the address emails come from, on the web address from step 1.
   - `EMAIL_RUN_SECRET`: 32 or more random characters, for the timer.
   - `RESEND_WEBHOOK_SECRET`: from step 3.
3. Resend > Webhooks: add `{NEXT_PUBLIC_APP_URL}/api/email/webhook` with
   delivered, bounced, complained, failed and suppressed. Without it nothing
   stops a bad list, so don't open sending to artists before it works.
4. Run the database updates (0012, 0013, 0014) before the code goes live.
5. Add yourself to `app_admins` (see The admin page).
6. Terms: say artists are responsible for who they email, that the team can read
   their emails, and that sending can be paused. The send page already says the
   middle one.

Not built: open and click tracking, automatic follow-ups, scheduled sending,
pictures inside emails, connecting an artist's own Kit.
