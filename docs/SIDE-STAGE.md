# Side Stage

A room of their own for everyone on an artist's email list: songs, a chat, polls
and a map of where the fans are. It's the inner circle, and the email list is the
guest list. Each artist can give their room another name.

Built 1 Jan 2027 (migration 0025). Not live yet.

## How it goes

1. **The artist** opens it from Side Stage in the menu (`/side-stage`), writes a
   welcome and presses Open the room. Every room starts shut.
2. **They drop things in:** words, a song (MP3 or M4A, up to 30 MB), a picture or
   a poll on the stage; words or a song in the chat.
3. **Invite your fans** writes a draft in Emails with a Come in button. Nothing is
   sent until the artist sends it. After dropping a song, Tell your fans by email
   does the same for that song.
4. **A fan** presses the button and they're in. Or they go to
   `thefrontrow.fans/{artist}/side-stage`, type their email, and get a link.
   The first time, they pick a name, say they're 16 or over, and can put their
   town on the map.
5. **In the room:** the stage (only the artist posts, fans reply, love and vote),
   the chat, and the map.

## Who gets in

- People on that artist's list who haven't unsubscribed. Unsubscribing closes the
  room to them straight away. Someone the artist removed can't come back in until
  the artist lets them.
- **Each way in works once.** A link lasts an hour. An email's button lasts 30
  days. Opening the page doesn't use it up (mail apps open links to check them):
  pressing Come in does. A used one offers to email a new one, to the address it
  first came to.
- Asking for a link says the same thing whether or not the address is on the list.
  A fan can ask once every 45 seconds, and 6 times an hour.
- After that, a cookie keeps that browser in for 180 days. Links and cookies are
  only kept scrambled.

## Who sees what

- **Fans** see names, towns (only from people who added theirs) and words. Never
  an email address. Nothing they're sent holds one.
- **The artist** also sees emails (People), and on the map, hollow rings for towns
  on their list where nobody has come in yet.
- **Coaches, the AI assistant and Artist OS** get nothing from the room.
- **Another artist** can't see or touch any of it, even with a post's id.

The tables have no access at all for browsers. Everything goes through
`/api/room`, which works out who's asking from a sign-in or a cookie
(`src/lib/room/visit.ts`), and the database checks again that what they touch is
in their own room.

## Keeping it nice

- A fan can ask the artist to look at a message. The artist sees a flag. Once three
  fans have asked, other fans don't see it until the artist has decided.
- The artist can take anything down, remove a fan (everything they wrote goes too),
  or turn off talking for a while.
- Fans: 6 messages in 30 seconds, no repeating themselves, and no pressable links.
  They can't use the artist's name.

## Songs

They go straight from the artist's browser to a private bucket (`room-songs`),
because the web host stops anything over about 4.5 MB. The player asks for a
private address that works for 4 hours. Fans can only download a song if the
artist ticked that. Anyone who can play a song can record it: that's true
everywhere.

## Staying up to date

The page asks every 4 seconds while someone is using it, every 20 seconds once
they've been still for 2 minutes, and never while the tab is hidden. If nothing
changed, the answer is tiny. Each ask is one request to the web host, so a busy
room costs something: 100 fans in the room for an hour is about 90,000 requests.
If that gets dear, Supabase's live updates can replace it.

## The map

Whole countries light up, and the more fans, the brighter: one fan is enough to see,
and the country with the most is full. The artist's map counts everyone on their
email list, because most fans only ever say their country. Fans only see countries
and towns from people who put their own town on the map (`src/lib/room/lands.ts`).

`scripts/make-land.mjs` drew it, by hand, as dots, and gave each dot its country. `src/lib/room/cities.ts` has the
towns a fan can pick. We only ever keep a town, never an address or where their
phone is.

## Checks

- `npm run test:room`: 70 checks on who can do what, with the builder running
- `npm run test:checks`: the map, towns and names
- `npm run test:side-stage` in Artist OS: the whole thing in a real browser
