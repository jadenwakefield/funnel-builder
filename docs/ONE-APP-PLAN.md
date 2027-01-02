# One app: the plan

*1 Jan 2027. Jaden said yes to Part 1 the same day: built on `studio`, waiting for his yes to go live. Part 2 is a plan only.

**The goal:** an artist signs in once and everything they need is there, funnels included. They never notice that two apps were put together.

## Where things are

- **Builder, live:** the old design, plus newer work (setup page, Kit, "I make music too", mobile numbers, title fonts, inner circle page). Shared address `thefrontrow.fans`, sign-in at `app.thefrontrow.fans`.
- **Builder, finished but not live:** the redesign, [PR 33](https://github.com/jadenwakefield/funnel-builder/pull/33), branch `studio`. It clashes with the newer live work in 11 files.
- **Artist OS, live:** opens the builder signed in, in a new tab.
- **The look already matches.** The redesign uses Artist OS's own colours, fonts (Inter and Archivo) and parts. Buttons, text boxes and tabs are the same files.

## Part 1: the new design goes live

1. **Combine** the redesign with the newer live work. Everything from both stays.
2. **Bring the newer screens into the new look:** setup (the first thing a new artist sees), the Kit settings, the title font picker, mobile numbers and "I make music too" on Fans and forms.
3. **Catch up with Artist OS:** its menu got simpler on 29 Dec (one plain word a row), and it has a light mode, which the builder doesn't. Add light mode, and follow the same menu rules.
4. **Check every screen** on desktop and phone: signed out, brand new artist, artist with fans.
5. **Pictures to Jaden**, then live on his yes. Undo: publish the previous deploy in Netlify.
6. **One real run:** a new artist signs in, makes a page, a fan joins on a real phone, the email arrives.

**Done when:** an artist can go from first sign-in to a live page without help.

## Part 2: one app

### Step A. It feels like one app

*Built 1 Jan on `artist-os-fans`, not live. Artists sign in at `app.thefrontrow.fans`, in Artist OS (Jaden, 2 Jan). Side Stage was added to the menu too (`SIDE-STAGE.md`).*

- Funnels opens in the same tab, with the same menu on the left.
- Funnels becomes a row that folds open, like Brand does:

| Artist OS menu | Under Funnels |
|---|---|
| Dashboard, Academy, Releases | Pages |
| **Funnels** | Inbox, Emails, Stats |
| Fans, Offers, Numbers | Downloads and offers, Surveys |
| Goals, Routines, Brand, Lessons | Listening parties, Unlock pages |

- One sign-in and one Sign out. One name and one light or dark choice.
- Search finds pages in both.
- **One sign-in address for artists.** Today it's `app.jadenwakefield.com` for Artist OS and `app.thefrontrow.fans` for the builder. **Jaden picked `app.thefrontrow.fans` (2 Jan).** It moves to Artist OS, `app.jadenwakefield.com` is finished with, and the builder is planned at `funnels.thefrontrow.fans`. The clicks are in Artist OS's `docs/DEPLOY-LITE.md`, "The Front Row address".

### Step B. Fans fill the room by themselves

`sosa-portal/docs/FUNNEL-FANS-PLAN.md`, *built, not live.* Sign-ups fill the Dashboard's room and release results, and Fans gets a Sign-ups tab. The builder stays the only home for names and emails, so there's one list.

### Step C. Nothing is there twice

| Today | After |
|---|---|
| Artist OS's own landing pages and fan emails (behind a switch, out of the menu) | Removed. The builder does both |
| Offers in both | One Offers page: the offer, its price, and what it gives away. Funnel sales go in the same sales log |
| Settings in both | One Settings page |

### Step D. One project, one database

Worth doing for upkeep: one place to fix things. **Artists won't see a difference**, and it's the only step that moves real fans' details. So it comes last, after a few weeks of artists using it.

- The builder was made for this: same tools, and every row already belongs to an artist. But a few tables have the same name in both (`profiles`, `fan_contacts`), and accounts have to be matched up.
- Rehearse the whole move on a copy first, and count everything before and after: fans, pages, emails, unsubscribes.
- Live links, unsubscribe links and download links in emails already sent must keep working.
- Keep the old database untouched for 30 days.

## Websites

The website feature (home page, menu, templates, buying a domain step by step) comes **after step A**, so it's built once, in the joined app.

## Rules for the work

- One branch at a time in the builder. No new builder features in another chat until Part 1 is live: that's how the clash happened.
- Each step goes live by itself, only on Jaden's yes, and can be undone.
- Artist OS has unsaved notes on `simpler-menu`. Those get saved first.

## Jaden's decisions

1. Start Part 1?
2. ~~Before step A: which sign-in address do artists use?~~ `app.thefrontrow.fans`.
3. Before step D: is it worth doing yet?
4. Any time: Artist OS pages take 2.4 to 3 seconds on the server, because it's in the US and the database is in Sydney. Netlify Pro (US$20 a month in place of US$9) allows a Sydney server. The builder is set up the same way.
