# The Inbox

Asked for by Jaden on 26 Dec 2026: signing in with one address, sending from a
second and getting replies at a third was too much. Now fans see **one** address,
their replies land in **Inbox** in the builder, and answers go out from that same
address. Nobody's own email account is involved.

## How it works

1. Each artist gets an address on the web address in `EMAIL_FROM`, made from their
   artist name the first time they save who their emails are from: "Test Artist"
   becomes `testartist@mail.example.com`. They can change it in Settings. Old ones
   keep working and nobody else can take them (ten at most, `inbox_names`).
2. Every email to their fans comes from it, and replies go back to it.
3. When one arrives, Resend tells `/api/email/webhook` (`email.received`). That
   only says who it's for, so the builder asks Resend for the words
   (`mail/inboxStore.ts`) and saves them (`inbox_receive`).
4. The artist gets "Sam wrote to you 💬" on Telegram if it's connected: once until
   they've read it, and never the words themselves.
5. An answer goes straight out, with no unsubscribe line, and joins the
   conversation in the fan's own mail app.

- **An artist can show their own web address instead.** Fans of Jaden see
  `jaden@jadenwakefield.com` (`src/lib/mail/seen.ts`), and their replies still go
  to the builder address, with Jaden's name on it. See "An artist's own address".
- **One conversation per person**, newest on top.
- **It can't go twice.** Each answer has an id. Pressing Send again uses the same
  one, and Resend and the database both remember it.
- **Left out:** out-of-office notes, bounces, newsletters, and more than 30 emails
  an hour from one person.
- **"We couldn't check this really came from them"** shows when the email fails the
  usual sender checks (DMARC, or DKIM when there's no DMARC).
- **Only the words are shown**, never the sender's own layout or pictures, so
  nothing in an email can run or track the artist.
- **Files** stay at Resend and open from there for 30 days.
- **Artists can only answer.** They can't start a conversation from here, and a
  paused artist can't answer.
- Removing a fan, or pressing Delete, removes the conversation for good.
- The admin page doesn't show Inbox conversations.

Known limits: if an answer bounces, the artist isn't told. Answers can't have files.
Replies to emails sent before the Inbox was on still go where they went before.

## Putting it online

`RESEND_RECEIVE_KEY` is the switch. Until it's set, replies go to each artist's
usual email, exactly as before. So it goes in **last**.

1. Run database update 0019. It's safe before the code goes live. It also gives
   artists who are already set up their address.
2. Put the code online.
3. Resend > Domains > the sending address > turn on **receiving**, and add the MX
   record it shows to that address's DNS. It must be on the subdomain
   (`mail.example.com`). On the main address it would take over the artist's own email.
4. Resend > Webhooks > the one that's already there: add `email.received`.
5. Resend > API keys: make one with **full access** (a sending key can't read
   emails). Add it in Netlify as `RESEND_RECEIVE_KEY`, then deploy again.
6. Send an email to your new address, see it in Inbox, and answer it.

To switch it off, remove the key and deploy again.

## An artist's own address

`jadenwakefield@mail.jadenwakefield.com` was too clunky, so an artist's emails can
come from an address on their own web address. Their usual mailbox isn't touched.

1. Resend > Domains > add their web address, for **sending only**. Never turn on
   receiving for it: that would take over their own email.
2. Add the records it shows to their DNS and wait until Resend says **Verified**.
3. Add a line to `src/lib/mail/seen.ts`: their builder address, then the address
   fans see. If it goes online before Resend has verified it, their emails wait.

Only replies reach the Inbox. A brand new email to their own address goes to their
usual mailbox. They can't change the name part of their address in Settings.

## On this computer

Nothing real comes in here. Put `RESEND_RECEIVE_URL=http://127.0.0.1:3400` in
`.env.local`, run `npm run fake:resend`, and write in as a fan:

`curl -X POST http://127.0.0.1:3400/write -d '{"from":"Sam <sam@fan.test>","to":"testartist@funnel.test","subject":"Re: Hi","text":"Love it"}'`

Answers land in the test inbox at http://127.0.0.1:54324.

Checks: `npm run test:checks` (reading emails safely) and `npm run test:inbox`
(who can see what, in the local database).
