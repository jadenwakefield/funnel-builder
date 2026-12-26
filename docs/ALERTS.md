# Phone alerts

A Telegram message on the artist's phone each time a new fan joins, with their
name, email, city, and the funnel or song page they came from. Added 26 Dec 2026.

Telegram and not WhatsApp: a Telegram bot is free and can message people straight
away. WhatsApp needs a Meta business account and message wording approved by Meta,
and usually charges per message. No AI is involved: the builder already knows the
moment a fan joins.

## How it works

1. **Settings > Phone alerts > Connect Telegram** makes a link (and a QR code)
   that opens the bot. The artist presses Start, and the page shows Connected.
2. A new fan is saved, and the database adds a row to `fan_alerts`
   (`fan_alert_queue`, migration 0017). This covers funnels and song pages.
3. Straight after the page answers the fan, `runAlerts` sends what's waiting.
   Anything that fails goes again with the 5-minute timer, for up to a day.

- **Replies too.** With the Inbox on (docs/INBOX.md), "Sam wrote to you 💬" when
  someone writes, once until it's read.
- **New fans only.** Not an uploaded list, and not a fan who joins a second time.
- **A rush is one message.** A phone gets at most one message every 5 seconds, and
  fans who join in between share it. It names the first ten.
- **An alert can't stop a sign-up.** If it can't be queued or sent, the fan is
  still saved and still gets their gift.
- **Turning it off:** Disconnect on the page, or send the bot `/stop`. Blocking the
  bot in Telegram disconnects it too, at the next fan.
- Very rarely, a fan is announced twice (Telegram got the message, but the server
  stopped before writing that down). Never missing one matters more.

## Privacy and safety

- Fans' names and email addresses pass through Telegram. Say so in the privacy
  policy if artists other than Jaden use this.
- The link works once, for 15 minutes. Only its hash is saved.
- The bot only talks in private chats, never groups.
- `/api/telegram` only accepts calls with the secret Telegram was given. It's made
  from the bot's token, so there's nothing else to set.

## Putting it online

1. In Telegram, open **@BotFather**, send `/newbot`, and pick a name and a username.
   It gives you a token.
2. In Netlify, add it as `TELEGRAM_BOT_TOKEN` (never in the code or a chat).
   `NEXT_PUBLIC_APP_URL` must be set too.
3. Run database update 0017 (safe to run before the code goes live).
4. Put the code online, open Settings and press Connect Telegram. The builder
   tells Telegram its own address then, so there's no webhook to set up.

Retries need the timer, which needs `EMAIL_RUN_SECRET` (docs/EMAIL.md). Without it,
alerts still go out as fans join, but one that fails waits for the next fan.

One bot does every artist: each connects their own phone to it. If the token is
ever changed, press Connect Telegram again once, so Telegram gets the new secret.

## On this computer

With a local database, alerts only go to a pretend Telegram, even if a real token
is set. Put `TELEGRAM_API_URL=http://127.0.0.1:3300` in `.env.local` and run
`npm run fake:telegram`. What it was sent is listed at http://127.0.0.1:3300.

Checks: `npm run test:checks` (wording, security) and `npm run test:alerts` (the
queue and who can see what, in the local database).
