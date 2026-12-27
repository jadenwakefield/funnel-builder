# Funnel Builder: spec

Status: **approved with changes by Jaden (6 Dec 2026)**. This version includes his changes:

- It's a general funnel builder anyone can use for any job, not one built for a single use. Artist funnels are just one use.
- The music player is an **embed** (Spotify, SoundCloud, YouTube and so on), and the "unlock after N seconds of listening" is a feature of the builder, set up by the user.
- Buttons that are waiting to unlock stay **visible with a timer** and become clickable when it runs out. They don't appear from nowhere.
- There's no separate gift block. The gift sits **behind a button**: the fan presses it, enters their email, and the gift is sent to them.
- Offer cards are **products the user sells**, which go into a **Stripe checkout**. Stripe is part of the plan, built straight after email capture.

Go High Level's funnel builder is the reference for **structure and features only**. No design, copy, code or assets are copied from it.

---

## 1. Goals and rules

1. **Works for anyone.** Every behaviour is a setting the user picks (what unlocks, when, what a button does, where a form goes). Nothing is built around one kind of funnel. Starter templates can be artist flavoured; the builder itself isn't.
2. **Email capture first, then checkout.** The first working version: build a page with an email form, publish it, and collect opted-in contacts. Then Stripe checkout with products, order bumps and upsells.
3. **Phones first.** Published pages are opened on phones. Every block must work at 375px wide. The editor is for a laptop, but must not break on a phone.
4. **Same stack as Artist OS** so the merge is a copy, not a rewrite: Next.js 16 App Router, Tailwind 4, Supabase (Postgres, RLS on every table, magic-link auth, storage), TypeScript, Stripe, Resend.
5. **The owner owns every row.** Every table has `artist_id` (named that so it merges straight into Artist OS; in this app it just means "the account that owns it"). The server takes it from the session, never from the browser.
6. **Spam Act 2003.** Opt-in only, **single opt-in** (decided 12 Dec: no "confirm your email" step), a clear consent line right under the form's button (no tick box: pressing the button is the yes), the exact line saved with each fan, a working unsubscribe link in every email or text, unsubscribes respected. Same rules as Artist OS `fan_contacts` (migrations 0005, 0017, 0018).
7. **Easy to tweak.** One folder per block. Adding or changing a block touches that folder and one line in a registry, nothing else.
8. **What you see is what visitors get.** The editor canvas and the public page use the same renderer.
9. **Copy:** Australian spelling, plain short sentences, no hype.

---

## 2. How it fits together

A funnel is a list of steps. Simple as that.

```
Funnel  (e.g. "Midnight single")          → /f/midnight
 ├─ Step 1: Listen        (page)           → /f/midnight          (first step)
 ├─ Step 2: Check your inbox (page)        → /f/midnight/inbox
 ├─ Step 3: Checkout      (checkout)       → /f/midnight/checkout
 ├─ Step 4: Add the hoodie? (upsell)       → /f/midnight/hoodie
 └─ Step 5: Thank you     (page)           → /f/midnight/thanks
```

- A **funnel** is an ordered list of **steps**.
- A **step** is a page with an ordered list of **blocks**. Step types: page, checkout, upsell (checkout and upsell arrive with Stripe).
- A **block** is one thing on the page: heading, music embed, button, form, and so on.
- Buttons and forms move the visitor between steps ("next step", "go to step X").

### Layout model

- A page is a **single column list of blocks**, top to bottom.
- A **Columns** block holds 2 or 3 columns, each with its own list of blocks. Columns stack into one column below 640px.
- A **Section** block is a coloured or image background band that holds a list of blocks (for hero areas).
- Nesting stops at one level: no columns inside columns. This keeps pages tidy on phones and drag and drop predictable.

---

## 3. Blocks

Every block has the same shape:

```ts
type Block = {
  id: string;              // stable across saves
  type: BlockType;         // "heading" | "text" | ...
  props: object;           // content, checked by the block's schema
  style: BlockStyle;       // shared, limited style options (below)
  unlock?: Unlock;         // locks and conditions (section 4)
  children?: Block[][];    // only Columns (one list per column) and Section (one list)
};
```

**Shared style options** (kept small so pages stay tidy on phones): alignment (left, centre), spacing above and below (none, S, M, L), width (narrow, normal, full), text colour (theme text, muted, accent), hide on phone / hide on desktop. No free pixel positioning.

**Theme** is per funnel: background, surface, text and accent colours, heading font, body font, corner roundness. Blocks only use theme colours, so changing the theme restyles the whole funnel.

### Version 1 blocks

| Block | What the user sets | Notes |
|---|---|---|
| **Heading** | Text, size (big, medium, small) | |
| **Text** | Paragraphs with bold, italic and links | A small markdown subset, rendered safely (no raw HTML) |
| **Image** | Image, alt text, optional link | |
| **Video** | YouTube or Vimeo link, or an uploaded MP4 | YouTube via `youtube-nocookie.com`. Reports watch time for unlocks |
| **Music embed** | Paste a link or embed code from Spotify, SoundCloud, YouTube, Apple Music, Bandcamp and others | Optional, goes anywhere on the page. Reports listening time where the service allows it (section 4) |
| **Button** | Label, what it does (below), locked until… (section 4) | |
| **Email form** | Fields (email always; name, phone, city optional), button label, consent text, what happens after (section 6) | Consent line under the button (no tick box). Hidden honeypot against bots |
| **Countdown** | Fixed date and time, or "N minutes from this visitor's first visit"; what happens at zero (hide, show a message, go to a step) | Shows in the visitor's own time zone |
| **Offer card** | Pick a product the user sells; show picture, name, price, short text; button "Buy" or "Add to order" | Goes to the funnel's checkout step with that product |
| **Spacer / divider** | Height, or a line | |
| **Columns** | 2 or 3 columns, ratio | Stacks on phones |
| **Section** | Background colour or image, padding | Holds other blocks |

**Button actions:** go to next step · go to step X · open a link · scroll to a block · open an email form (pop-up) · buy a product (checkout).

**Embeds are not pasted as raw code.** The pasted link or embed code is read for its service and track, and the page builds its own player from that. That stops someone pasting a script into a public page. Unknown services are refused with a plain message.

### Later blocks (not v1)

Social links, testimonial/quote, FAQ (accordion), event dates, pre-save, image gallery, progress bar, reusable header/footer, custom HTML (would need sandboxing).

---

## 4. Locks and unlocks (a feature of every block)

Any block can be set to wait for something. The user picks **what it waits for** and **how it looks while waiting**.

```ts
type Unlock = {
  when: Trigger[];                 // all must be true (AND) in v1
  whileLocked: "show_locked" | "hide";
  // show_locked: visible but not clickable, with a timer or progress ring
  //              ("Unlocks in 0:24") that counts down as the trigger fills.
  // hide:        appears (fades in) when unlocked.
  lockedLabel?: string;            // e.g. "Keep listening to unlock"
};

type Trigger =
  | { kind: "listened";      blockId: string; seconds: number }  // a music embed or video, seconds actually played
  | { kind: "time_on_page";  seconds: number }
  | { kind: "joined" }                                           // this visitor submitted an email form in this funnel
  | { kind: "countdown_ended"; blockId: string }
  | { kind: "clicked";       blockId: string };
```

Example: "the gift button becomes clickable after the song has played 30 seconds" = Button, locked until `listened(songBlock, 30)`, shown locked with a timer. Pressing it opens the email form that sends the gift.

- **Buttons default to "show locked"** (visible, greyed, with the timer); other blocks default to "hide". Either can be changed.
- The timer only moves while the song or video is actually playing. Pausing pauses it. Skipping ahead doesn't count.
- Once unlocked it stays unlocked for that visitor's visit.
- In the editor a locked block shows its locked state, with a "preview unlocked" switch.

**Listening time by service** (what each embed allows us to read):

| Service | Exact listening time? | How |
|---|---|---|
| Spotify | Yes | Spotify's embed player API reports position and pause |
| SoundCloud | Yes | SoundCloud's widget API reports play progress |
| YouTube, Vimeo, uploaded MP4 | Yes | Their player APIs report play time |
| Uploaded audio file | Yes | Our own player |
| Apple Music, Bandcamp, others | No | Timer starts when the visitor first taps the player and runs from there. The editor says this is approximate |

**Locks are a page experience, not security.** Anything that must stay private (a gift file) is also checked on the server (section 6).

Later: OR groups, device rules, URL/UTM rules ("came from an Instagram ad").

---

## 5. The editor

```
┌──────────────┬───────────────────────────────┬────────────────┐
│ Steps        │  [Phone | Tablet | Desktop]   │ Block settings │
│  1 Listen  ● │                               │  Content       │
│  2 Inbox     │       the page canvas         │  Style         │
│  3 Checkout  │   (click a block to select,   │  Unlock        │
│ + Add step   │    drag to reorder)           │                │
│──────────────│                               │                │
│ Add a block  │                               │                │
│  Heading     │                               │                │
│  Text  ...   │                               │                │
└──────────────┴───────────────────────────────┴────────────────┘
 Top bar: funnel name · Saved · Undo / Redo · Preview · Publish
```

- **Add**: click a block in the left list (adds under the selected block) or drag it onto the canvas.
- **Reorder**: drag, or the up/down buttons on the selected block (keyboard friendly). Drag and drop uses `@dnd-kit` (mouse, touch and keyboard).
- **Edit**: right panel, three tabs: Content, Style, Unlock.
- **Also**: duplicate, delete, undo/redo.
- **Device toggle**: phone (375px), tablet (768px), desktop. Phone is the default.
- **Autosave** of the draft. Publishing is a separate button.
- **Preview** opens the draft as visitors will see it, with locks working.

### Code layout

```
src/blocks/
  registry.ts            ← one line per block
  heading/
    index.tsx            ← label, icon, defaults, settings field list and Render
                           (Render is used by the canvas AND the public page)
  ...
src/editor/              ← canvas, panels, drag and drop, undo, autosave
src/runtime/             ← page renderer, locks engine, embed players
src/lib/                 ← types, block tree helpers, embed parsing, safe Markdown
```

Adding a block = new folder + one registry line. The settings panel is built from each block's field list, so a new option is usually one line.

### What we took from the GHL help docs

Only the structure, never the design, copy, code or assets:

- A funnel is an ordered list of steps; each step is one page with its own path.
- A page is built from sections, rows (our Columns) and elements (our blocks). We kept one level of nesting: Section holds blocks or Columns, Columns hold blocks.
- Left panel to add things, canvas in the middle, settings on the right, a device toggle and a preview.
- Forms can sit on the page or open as a pop-up from a button.
- Countdowns come in fixed-date and evergreen (per visitor) types.
- Order bumps and one-click upsells sit on checkout and upsell steps (version 2).

What we do differently: unlocks are a setting on every block (GHL has nothing like the listen-to-unlock button), locked buttons show a timer instead of appearing from nowhere, and phone is the default editing width.

---

## 6. Publish flow, email capture and gifts

### Publish

1. The editor saves to the step's **draft**.
2. **Publish** checks the funnel (slugs set, buttons and forms point at real steps, locks point at blocks that exist), copies the whole draft (name, theme, every step) into `funnels.published`, and keeps a copy in `funnel_versions`. Draft edits, including deleting a page, never touch the live funnel until the next publish.
3. Visitors only see published content. Unpublish takes it offline.
4. **URLs**: `/f/{funnel-slug}` and `/f/{funnel-slug}/{step-slug}`. Every artist but the first has their own links, or their own domain: `docs/ADDRESSES.md` (27 Dec).
5. Public pages are server-rendered from the published JSON, with small client parts for embeds, locks, forms and countdowns.
6. **Visitor numbers** (no personal data): a random visitor id cookie and events (`view`, `unlock`, `click`, `signup`, `confirm`, `gift`, later `purchase`).

### Email form and gifts

What happens after a form is sent is a setting: go to a step, show a message, and optionally **send a gift**. The gift is a file the user uploads or a link, attached to the form (not a block).

```
Visitor presses the unlocked button → email form pops up (pressing its button is their consent)
  → server calls funnel_signup() with the service key (never from the browser)
  → email: "Confirm your email to get your gift" (Resend; logged only when EMAIL_DRY_RUN=1)
  → visitor sees "Check your inbox" (message or step, the user's choice)
Visitor presses the button in the email
  → /confirm/{token} → subscribed → gift download opens (and a second email with the gift link)
Every email has /unsubscribe/{token} (one click, no sign-in) and List-Unsubscribe headers.
```

Double opt-in and the gift work together: confirming the email is what delivers the gift, so the gift only reaches real inboxes. Gift files are private; the download goes through `/gift/{token}`, which hands out a short-lived signed link.

Same protections as Artist OS 0017/0018: consent required, email checked, one confirmation email per address per hour, a cap on sign-ups per page per 10 minutes, links work once and expire after 7 days, someone who unsubscribed can rejoin only by confirming again. Added here: a honeypot field, and the consent text the visitor saw is saved with the contact.

**Contacts screen**: everyone who joined, with status (waiting to confirm, subscribed, unsubscribed), funnel, step and date. Search and CSV export.

---

## 7. Checkout (Stripe, straight after email capture)

- **Products**: the user's things for sale (name, picture, price, currency, optional sizes/colours with stock). Offer cards and checkout steps pick from these.
- **Checkout step**: one main product (or whatever the visitor added from offer cards), an **order bump** tick box ("add the shirt for $25"), shipping details when a product needs posting. Stripe Payment Element embedded in the page.
- **Upsell step**: after paying, "add the hoodie?" with one click (the card is saved on a Stripe customer, so no re-entry; falls back to the bank's check if needed). Accept and decline each go to a step the user picks.
- **Orders** are written from Stripe webhooks only (never trusted from the browser), with idempotency.
- Jaden's existing `funnel-engine` repo already does order bumps and one-click upsells with Stripe and is the working reference.
- Each paid order also becomes a row in Artist OS `sales` after the merge.
- Stripe account connection per owner (Stripe Connect) is needed for "anyone can use it". Decision for when we get there: start with Jaden's own Stripe account for testing.

---

## 8. Data model

RLS on every table in the same migration that creates it; owners read and write their own rows. Visitors never read tables directly: public pages, sign-ups and orders go through the server (security definer functions, or the service key on the server only).

```sql
profiles (user_id pk → auth.users, display_name, created_at)   -- stand-in; Artist OS has its own

funnels (
  id, artist_id, name, slug unique check (slug ~ '^[a-z0-9-]+$'),
  status check in ('draft','published','archived'),
  theme jsonb, settings jsonb, published_at, created_at, updated_at
)

funnel_steps (
  id, funnel_id → funnels cascade, artist_id,
  position, name, slug, type check in ('page','checkout','upsell'),
  draft jsonb, seo jsonb,          -- the live copy lives in funnels.published
  config jsonb,   -- checkout: { bump: {product_id, label} , shipping }; upsell: { product_id, accept_step, decline_step }
  updated_at, unique (funnel_id, slug)
)

funnel_versions (id, funnel_id, artist_id, content jsonb, published_at)   -- one row per publish

assets (id, artist_id, kind check in ('image','audio','video','file'), bucket, path, name, mime, size_bytes, created_at)
-- buckets: funnel-media (public), funnel-gifts (private, signed links only)

-- Copied from Artist OS (0005 + 0017 + 0018), plus four new columns.
fan_contacts (
  id, artist_id, name, email, phone, city,
  opted_in_at, confirmed_at, unsubscribed_at, unsubscribe_token unique, source,
  funnel_id, step_id, consent_text, gift_asset_id,   -- new
  created_at, unique (artist_id, lower(email))
)
fan_confirmations (contact_id pk, token unique, sent_at)   -- no policies; functions only

funnel_events (id, artist_id, funnel_id, step_id, block_id, visitor_id, visit_id, view_id unique, type, seconds, ip_hash, created_at)   -- 0006; see "22 Dec, visit stats"

-- Checkout (built with Stripe, designed now)
products (id, artist_id, name, description, image_asset_id, price_cents, currency, needs_shipping, active, created_at)
product_variants (id, product_id, artist_id, label, stock, price_cents_override)
orders (id, artist_id, funnel_id, contact_id, stripe_customer_id, stripe_payment_intent_id unique,
        status, currency, total_cents, shipping jsonb, created_at)
order_items (id, order_id, artist_id, product_id, variant_id, kind check in ('main','bump','upsell'), amount_cents)
stripe_events (id text pk, type, received_at)   -- webhook idempotency
```

Functions: `get_published_funnel(slug)` (public, the published copy only, with the gift link stripped), `save_funnel_draft(funnel_id, doc)` (runs as the artist, one transaction), `funnel_signup(...)` (service role only), `fan_confirm(token)`, `fan_unsubscribe(token)`, `publish_funnel(funnel_id)`.

### Merging into Artist OS

- Funnel, asset, event, product and order tables move over as new numbered migrations.
- `fan_contacts` gains the four new columns; `fan_confirmations` and the confirm/unsubscribe functions already exist there.
- `products` either replaces or links to Artist OS `offers` (decide at merge).
- Existing `landing_pages` become one-step funnels.

---

## 9. Order of work

1. **1a (done, 6 Dec):** app scaffold; editor on local data (add, reorder, edit, duplicate, delete blocks; steps; phone/tablet/desktop preview); all v1 blocks render; lock settings and locked-button look in the editor.
   - Built: all 12 v1 blocks; drag to reorder (mouse, touch, keyboard) plus up/down buttons; nesting into Section and Columns; undo/redo; autosave to this browser; preview page with locks, timers, the pop-up form and step links working (nothing is sent).
   - Not yet: dragging from the block panel onto the canvas (adding is a click: under the selected block, or "Add a block here" in an empty spot); exact listening time for Spotify, SoundCloud and YouTube (the timer starts on the first tap until 1c); Publish is a disabled button until 1b.
2. **1b (done, 7 Dec, except uploads):** Supabase (local in Docker), magic-link sign-in, save and load, autosave, publish, public pages.
   - Built: migration `0001_funnels.sql` (profiles stand-in, funnels with a `published` copy, funnel_steps, funnel_versions; RLS on all; `save_funnel_draft`, `publish_funnel`, `get_published_funnel`); sign-in at `/login`; funnel list at `/`; editor at `/edit/{id}` autosaving to the database; draft preview at `/edit/{id}/preview/{step}` following edits live; live funnels at `/f/{funnel}` and `/f/{funnel}/{page}`. `npm run test:rls`: 30 checks pass.
   - Not yet: uploads (images, audio, gifts) move to 1c with the gift flow; publish doesn't yet check for broken links between blocks and pages; the email form on a live page says sign-up isn't switched on (1c); a made-up `/f/` address shows the 404 page but with status 200, because the page streams.
3. **1c:** locks working on public pages (Spotify, SoundCloud, YouTube, uploaded audio listening time), email form end to end with double opt-in, gift delivery, unsubscribe, contacts and CSV, RLS tests, 375px check.
4. **2:** products, Stripe checkout, order bump, one-click upsell, orders.
   - **9 Dec, polish:** YouTube videos play inside the funnel (inline on iPhones) and the unlock counts real seconds watched through YouTube's player API: pausing stops it, skipping ahead doesn't count, and it falls back to the first-tap timer if YouTube's script can't load. New funnels can start from a music video or a song. A failed save now says so instead of showing "Saving…" forever.
   - **9 Dec, music video layout:** two new blocks. **Hero**: full-width photo header (logo, artist name, small line, big italic title in Playfair Display, fade into the page); with no photo it uses the page's YouTube video cover. **Reward card**: while locked, a lock, a line of text, a progress bar and "0:08 / 0:30", plus an optional locked preview row; when unlocked, a glowing card with a tilted photo, a checklist and a button (same actions as Button). The music video starter uses Hero, Video and Reward card. The default theme is now the Artist OS brand (#0b0b0c, #141415, #f7f5f0, #a3a09a, gold #e2b84b).
5. **Later:** templates, email sequences, Meta Pixel, own domains, A/B tests, version restore, more blocks, OR and UTM rules.

### 9 Dec, a seamless fan flow

- **Unlocks stick.** On the public page an earned unlock is saved on the fan's device, so a fan who comes back never re-watches the 30 seconds. The celebration only plays the moment it's earned. The artist's preview forgets when the tab closes. Add `?fresh` to a public link to see it as a new fan.
- **Off-screen unlock.** If the reward opens while it's below the screen, a gold "… unlocked ↓" note rises from the bottom. Tap it to jump there.
- **Already joined.** A fan who filled in the form sees "You're in. See what's next" and skips straight to the page the form leads to. "Joined" is kept on their device (public page).
- **Email typos.** The pop-up suggests a fix for slips in common domains ("gmial.com"). One tap accepts it; pressing the button again keeps what they typed.
- **Check your inbox block** (`inbox`). Shows "You're in, Name", the address the email went to, two steps, an "Open Gmail/Outlook/Yahoo/iCloud" button for those providers, a spam tip, "Wrong email? Change it" (goes back and reopens the form with their details filled in), and an optional extra link. The fan's name and email stay in this tab only and are never sent.
- Pages fade in between steps.
- **No tick box on email forms** (Jaden, 9 Dec: every extra step loses fans). Pressing the button is the yes. The consent line sits right under the button, so they read it before pressing: "By joining, you agree to get emails from …". Allowed under the Spam Act 2003 when the wording is clear; the double opt-in email (1c) confirms it again. Forms saved with the old tick-box wording ("Yes, email me…") show the new default line.
- **Email form inside the Reward card** (form "Show the form" → "Inside the Reward card"). Jaden, 9 Dec: the page must never change so the music video keeps playing. The card goes reward → email boxes (with Back) → "You're in" (the funnel's inbox block settings, from the form's next page). "Wrong email? Change it" reopens the boxes filled in. Nothing reloads; only the card changes.

### 9 Dec, colours and photo uploads (for other artists)

- **Look panel.** Eight ready-made looks (Gold, Neon, Rose, Ocean, Ember, Violet, Paper, Blush), each just a background and a brand colour. "Brand colour" sets buttons, the progress bar and glow, with black or white button text picked automatically. "Background" works out panels, text and muted text. The six separate colours sit under "Fine-tune each colour". Readability warnings (WCAG contrast) show with a one-tap "Fix it". Maths in `src/editor/colour.ts`.
- **Photo uploads** (migration 0002, bucket `media`). Every photo field has "Upload a photo", drag and drop, or "Or paste a link". The browser shrinks photos to 2000px on the longest side (JPEG, or WebP for PNG/WebP so see-through logos stay see-through; GIFs untouched). `POST /api/media` takes the artist from the session, checks the file really is an image (10 MB max), and saves it to `<user id>/<random>.<ext>`. Storage RLS: artists write only their own folder; anyone can view by link. `test:rls` covers it (37 checks).

### 12 Dec, fans are saved (single opt-in, optional mobile)

- **Single opt-in** (Jaden: "They want to be added to the list. That's why they gave me their email."). Pressing the button saves the fan straight away. No confirm email, no "check your inbox" screen. This replaces the double opt-in plan in 1c.
- **Mobile is optional.** "Ask for mobile" puts a "Mobile (optional)" box on the form. When it's on, "If you add your mobile, you agree to get texts too." is added to the consent line unless the artist's wording already mentions texts (texts are covered by the Spam Act too).
- **Saving** (migration 0003, `fan_contacts`). The form posts to `POST /api/join` (public). The server finds the form in the *published* funnel, works out the consent line itself (`src/lib/consent.ts`, the same code the page shows), and calls `fan_join()` (service role only). The artist comes from the funnel. One entry per artist and email (lower case): joining again updates it and clears an unsubscribe (a fresh yes). The bot trap field, a 20-an-hour limit per connection (hashed, never stored raw), and a check that the form is on the live page stop junk.
- **"You're in"**: the card (or the "You're in" page) thanks them by name, shows the email they used with "Wrong email? Change it" (the corrected email replaces the wrong entry, within an hour), and the form's gift as a "Get your download" button if it has one. The gift link stays off the page until they join. When joining really sent them an email, it also says "An email is on its way. Can't see it? Check your junk folder and mark it as not junk." (27 Dec).
- **Unsubscribe**: `/u/{token}` asks first, then unsubscribes on a button press (so email link checkers can't unsubscribe anyone). Every future email or text must carry this link.
- **Fans** (`/fans`, linked from the funnel list): everyone who joined, with mobile, funnel and date, and "Download as a spreadsheet" (CSV with the consent line each fan agreed to; cells can't run as formulas).
- Fixed: photos in `public/media` with a capital extension (".JPG") sent signed-out visitors to the sign-in page, so the hero photo was broken on the live page.
- `test:rls`: 52 checks, including fans (server-only saving, own fans only, no hand-added fans, unsubscribe asks first).

### 12 Dec, going live plan and the artist's own address

- **Where it runs.** The builder runs on its own Supabase project (decided 12 Dec; it moves into the Artist OS project when the funnel becomes a section there) and on Netlify at `fans.jadenwakefield.com` (Vercel was the first plan; see 15 Dec). Fans see the funnel at **jadenwakefield.com/music-video**: the Netlify site passes `/music-video` and `/music-video/*` through to the builder's `/f/music-video` (a 200 rewrite). The funnel's web address is its "Funnel web address" setting.
- **Code** (`src/lib/site.ts`): with `NEXT_PUBLIC_SITE_URL` and `NEXT_PUBLIC_APP_URL` set, links between pages use `/{funnel}/{page}`; scripts, styles, fonts and `/media` photos load from the builder (`assetPrefix`, plus a header allowing other sites for those files only); sign-ups post to the builder's `/api/join`, which accepts only the artist's site (CORS); "Live at" shows the artist's address. With neither set (this computer) nothing changes.
- **Tested** with a production build and a stand-in for Netlify on this computer: the page, photo, fonts, sign-up and moving between pages all work through the artist's address, and another site's sign-up is refused.
- **Copying a funnel online**: `npm run funnel:copy -- --slug music-video --to-env <file> --owner <email> [--write]` copies settings, pages, the live version and uploaded photos (new ids). Dry run by default. Fans aren't copied.

### 12 Dec, online setup so far

- Builder address: **fans.jadenwakefield.com** (go.jadenwakefield.com is Jaden's GoHighLevel Inner Circle page and stays as it is). The only place fans see it is unsubscribe links.
- Supabase project "Funnel Builder" (SoS Academy org, Sydney, free plan). Migrations 0001 to 0003 ran in the SQL editor and are recorded in `supabase_migrations.schema_migrations`, so `supabase db push` only adds new files. Auth: Site URL and the one allowed redirect are fans.jadenwakefield.com.
- Jaden's site (`jadenwakefield-site`, Netlify, deployed from the CLI) has the two `/music-video` rules in `netlify.toml`, to publish once the builder is online. DNS for jadenwakefield.com is at GoDaddy: `fans` needs a CNAME to Vercel there.

### 15 Dec, online on Netlify

- **Hosting: Netlify** (Vercel's account was under review). Project `jadenwakefield-fans` (team jadenwakefield), built from GitHub `main` on every push; Netlify works out the Next.js 16.5 build itself (Cache Components, `proxy.ts` and partial prefetching all work). New Netlify projects start Private: it was made public. Env vars: `NEXT_PUBLIC_APP_URL`, `NEXT_PUBLIC_SITE_URL`, `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY` (publishable key), `SUPABASE_SERVICE_ROLE_KEY` (secret key, marked secret).
- **DNS** at GoDaddy: CNAME `fans` → `jadenwakefield-fans.netlify.app`. Nothing else changed (`go` still points to GoHighLevel). HTTPS by Netlify.
- **`netlify.toml`** only adds `Access-Control-Allow-Origin: *` for `/_next/static/*` and `/media/*`: Netlify serves those from its CDN, where the `next.config.ts` header rule doesn't run, so fonts were blocked on jadenwakefield.com without it.
- **Sign-in link works on any device.** The default (PKCE) link only worked in the browser that asked for it, so opening it in the phone's Gmail app failed. Sign-in emails now use Supabase's implicit link: `/auth/callback` passes the `#` part on to `/auth/finish`, which posts the tokens back to `/auth/callback` (POST, `setSession` checks them). `/auth/callback` still takes `?code=` and `?token_hash=` (for a custom email template once custom SMTP is set up; Supabase won't let templates be edited before that). Supabase's built-in email sends only a few sign-in emails an hour.
- **Funnel copied up** with `funnel:copy` to jadenwakefieldmusic@gmail.com (his online sign-in). `.env.live` (gitignored) holds the online URL and secret key.
- **Jaden's site** deployed with the two `/music-video` rules (`npx netlify-cli deploy --prod --dir public` from `jadenwakefield-site`; backup `netlify.toml.before-funnel`).
- **Tested** on a phone-sized window as a signed-out visitor: jadenwakefield.com/music-video plays, unlocks at 30 s, a test sign-up saved online with its consent line, the unsubscribe link worked, then the test fan was deleted.
- The free-plan "Powered by Netlify" badge sits bottom right on both sites and covers part of the consent line under the button on a phone (the jadenwakefield.com site already had it).

### 15 Dec, any funnel address from inside the app

- **Jaden's site has one catch-all rule** (last in its `netlify.toml`): `/*` → `https://fans.jadenwakefield.com/f/:splat`, status 200, not forced. Real pages and files on the site, and the rules above it, always win; every other address goes to the builder. So a funnel's "Funnel web address" is live at jadenwakefield.com/{address} as soon as it's published, with no site deploy. Backup of the old two-rule version: `netlify.toml.before-catchall`. Tested on a preview deploy first: every page, file and old redirect unchanged.
- **Reserved names** (`RESERVED_ADDRESSES` in `src/lib/site.ts`): the site's own pages (home, terms, privacy, refunds, the old GoHighLevel addresses, list, assets ...). The editor refuses them, and so does saving. Keep the list in step with the site if it gets new pages.
- **Address field**: typed, then applied with "Use this address" (a live funnel moves to the new link at once and the old link stops working, so it isn't changed on every keystroke). Shows the full link with Copy. "Live at" follows the current address.
- **Duplicate** on Your funnels: a new draft "{name} (copy)" at "{address}-copy" (short ending if taken), new page ids with page links pointed at them, block ids kept (unlock rules name blocks; ids only need to be unique within a funnel).
- **Not found**: an address the builder doesn't have shows "This page isn't here" with a link to the artist's homepage. It returns 200, not 404 (it streams inside Suspense). The site's own 404.html is no longer reached.

### 16 Dec, link previews

- Each funnel sets what its link shows in WhatsApp, Messages, Instagram and Facebook (Open Graph and Twitter tags, canonical jadenwakefield.com address), from `src/lib/share.ts`. Editor: "When the link is shared" (title, short description, picture), stored in the funnel's `theme` (`shareTitle`, `shareText`, `shareImage`) so it's saved and published with the look. Empty boxes use the first page's Hero (title · artist, small line, photo), then the video's cover.
- Builder photos (`/media/...`) go through `/_next/image` at 1200 px (about 140 KB): WhatsApp skips large pictures. Bots (WhatsApp, Facebook) get the tags in the page head.
- The JW icon (`public/icon.svg`, full builder address in the root layout) replaces the Next.js one, so it also works through the artist's site.
- Apps cache previews per link for a while; a link already sent keeps its old preview there.

### 16 Dec, the /unlock coded funnel (branch `unlock-funnel`)

- A separate, coded funnel at `/unlock` (listen gate, email unlock with Kit, a free-item-plus-shipping tripwire with a bump, a one-click upsell, then thank-you). It doesn't use the builder's funnel tables or pages. Full notes and setup: `docs/UNLOCK.md`.
- Stripe Payment Element (custom checkout). The card is saved with `setup_future_usage=off_session` and the upsell is charged off-session. Printful v1 handles shipping rates and orders (drafts until `PRINTFUL_CONFIRM_ORDERS=yes`), behind `FulfilmentProvider`. Tables `unlock_leads` and `unlock_orders` (migration 0004).
- An order row is written before every charge. The thank-you pages and the Stripe webhook both settle it safely, so a payment always ends with a printer order or a logged failure that Stripe retries.
- `/unlock` is public in `src/proxy.ts`, and "unlock" is a reserved funnel address. Settings come only from env vars (`.env.example`), and live keys are refused without `UNLOCK_LIVE=yes`.

### 18 Dec, multi-artist /unlock (plan)

Business model (Jaden, 18 Dec): artists pay a monthly Artist OS subscription that includes the builder. Jaden takes **no cut of sales**. Each artist connects their own Stripe, Printful and Kit with "Connect" buttons. No pasted keys.

**A. Stripe connection (built 18 Dec).**
- Table `artist_connections` (migration 0005): one row per artist (`artist_id` from the session), `stripe_account_id`, `stripe_charges_enabled`, `stripe_details_submitted`, timestamps. RLS on: the artist reads their own row. Only the server writes (service key).
- **Payments** on the Settings page at `/settings` (signed in; it was `/connections` until 26 Dec): **Connect Stripe**, then status ("Connected" or "Needs details" with **Finish setting up**), and **Disconnect**.
- **Standard-style accounts on Accounts v1**, made with `controller` properties (`stripe_dashboard.type=full`, `fees.payer=account`, `losses.payments=stripe`, `requirement_collection=stripe`), not the old `type: 'standard'`. Stripe's migration guide says these match Standard, and `type` is no longer needed. The artist gets the full Stripe Dashboard, pays Stripe's fees and owns refunds and disputes.
- Why not Accounts v2: Stripe's v2 examples use a preview API version, and stripe-node 23.3.0 is pinned to `2026-11-18.endive`. v1 accounts work with v1 PaymentIntents and the `Stripe-Account` header, which phase C needs. Revisit when v2 is stable.
- Onboarding is Stripe-hosted (**Account Links**, `type=account_onboarding`). Links are single use and expire in minutes, so `/connections/stripe/refresh` makes a new one and sends the artist straight back. `/connections/stripe/return` reads the account and saves its status. Returning doesn't mean finished: `charges_enabled` decides "Connected".
- **An existing Stripe account can't be linked this way.** Account Links always make a new account (the artist can sign in with their usual Stripe login, and it sits beside their other accounts in the Dashboard). Linking an existing account needs OAuth, which Stripe says isn't recommended for new platforms. Add it later only if artists ask.
- **Disconnect** forgets the account here. Stripe has no platform-side "disconnect" for API-made accounts without OAuth. The artist can remove Jaden's platform in their own Stripe Dashboard, and the Connect webhook then clears the row.
- **Connect webhook** `/api/stripe/connect-webhook` (public, signature checked with `STRIPE_CONNECT_WEBHOOK_SECRET`): `account.updated` refreshes the status; `account.application.deauthorized` clears it. Uses `event.account`. In Stripe: Webhooks > Add destination > Events from **Connected accounts**.
- Platform key: `STRIPE_SECRET_KEY` (Jaden's platform account). Live keys are refused unless `UNLOCK_LIVE=yes`, as for /unlock.
- Tested 18 Dec on this computer, Stripe sandbox: the sign-in redirect; RLS (own row only, no browser writes); the "Connect isn't switched on" message; Connect Stripe → Stripe's sign-up (test values) → back to "Connected", with the row saved; Disconnect; and the page reading the status from Stripe on load. The Connect webhook isn't tested yet (needs the Stripe CLI or an online address).
- Sandbox Connect settings (Jaden, 18 Dec): sellers collect payments directly, website building or hosting, onboarding hosted by Stripe, the full Stripe Dashboard.
- Stripe's sign-up makes each artist a Stripe login with a password and two-step sign-in, even in test mode. Live mode also asks for ID.

**B. Offers and unlock pages (built 23 Dec).** How it works: `docs/UNLOCK.md`.
- **Every offer is optional (Jaden, 23 Dec).** A page can have a free download, a free physical item, or nothing at all: "I still want to put the custom URL and landing page in front of people to collect emails."
- **Offers** (`/offers`): one list per artist. Each is physical, digital or a service. Pictures are optional. Pages pick from the list.
- **Unlock pages** (`/unlocks`): song, snippet, address, the free choice, up to 3 paid add-ons, one upsell, Pixel id, draft or live. Fans see `/unlock/{slug}`.
- **A digital free offer is the email gift.** A physical one can have a separate email gift (Jaden, 18 Dec).
- **Going live needs only a snippet.** This replaces the earlier idea of blocking it until Stripe, Printful and Kit are connected: offers that can't be delivered are hidden instead, with the reason shown to the artist.
- Migration `0007_unlock_offers.sql`: `unlock_offers`, `unlock_funnels` (own rows; `status` can't be written from the browser; a page can only use its own artist's offers), page and artist on leads and orders, and `unlock_join`, which adds the fan to `fan_contacts`.
- The `UNLOCK_*` offer settings are gone. Kit isn't called for now: one shared key would mix artists' fans.

**C. Charges on the artist's own account (built with B, 23 Dec).** Built early because otherwise every artist's sales would land in Jaden's Stripe.
- The customer, payment and off-session upsell are made with `{ stripeAccount: acct_… }`, with no `application_fee_amount`. The browser uses `loadStripe(pk, { stripeAccount })`.
- Orders store `stripe_account_id`. The Connect webhook settles payments, and `event.account` must match the order's account.
- **Server reads after a write:** while drawing a page, Next.js answers a repeated identical GET from the first one, so an order just paid still read as unpaid and the buyer was told they weren't charged. The service-role client (`src/lib/supabase/admin.ts`) now sends a signal with every request, which turns that off.
- Tested 23 Dec on this computer with Stripe test cards: email only; free download + add-on + upsell (US$9 and US$50 on the artist's account, no fee); free physical item + shipping with the pretend printer, upsell declined; drafts hidden when signed out; phone width. Not tested: the webhook, bank-check cards and declined cards on the new pages.

**D. Printful connect.** Printful's OAuth app: Jaden registers an app in Printful's developer portal (needs his OK). Tokens are stored encrypted, server only. The artist picks the store and the tripwire variant in the settings. Until then, the mock printer in test mode.

**E. Kit connect.** Kit's OAuth app (register an app in Kit, needs his OK). Tokens encrypted, refreshed on the server. Tags are made in the artist's own Kit.

**F. Artist OS.** The subscription wall is built separately in `sosa-portal`. When merging, `artist_connections` and `unlock_funnels` move over as new migrations, and the Settings page sits behind the subscription check.

### 22 Dec, visit stats

Jaden was sending fans his funnel link with no way to see how many came, how long they stayed or how many signed up. Now he can.

- **Stats page** `/analytics` (signed in): "Stats" in the header of Your funnels, and on each live funnel. Date range: last 7 days, last 30 days (the default) or all time. `?funnel={id}` shows one funnel.
- **Per funnel**: visitors (unique), page views, visits, average visit time, sign-ups and conversion (sign-ups out of visitors). **Per page**: the same, with the average time on that page.
- **Counting** (`src/runtime/useTrackView.ts`, live pages only): a "view" when a page opens (after 300 ms). Then the seconds it has been on screen, sent every 30 seconds, when the tab is hidden and when the fan leaves (`navigator.sendBeacon`). Time only counts while the page is on screen. A visit is page views with no gap over 30 minutes.
- **Not counted**: the editor's preview (it doesn't use the live page). Links opened with `?fresh` (the artist testing). Bots and link previews (user agent check, `isBot`) and automated browsers (`navigator.webdriver`). Posts from any site but the artist's own or the builder. Floods (over 300 views an hour from one connection).
- **Route** `/api/track` (public in `src/proxy.ts`): plain-text JSON, so no CORS check runs first and beacons work. It always answers an empty 204. The origin rules are shared with `/api/join` in `src/lib/origin.ts`.
- **Database**: migration `0006_funnel_events.sql` (0004 and 0005 are on branch unlock-funnel). One row per page view, with `seconds` updated in place. RLS on: the artist reads their own rows. Writes only go through `track_view()` and `track_time()` (service role). `funnel_stats(since)` adds it up per funnel and page, as the artist.
- **Sign-ups** come from `fan_contacts`, not from events. Each fan counts once, in the range they first joined, on the funnel and page they last joined from.
- **Privacy**: a random visitor id in localStorage, no cookies, nothing about the fan. No IP address is kept, only a hash for the flood limit. The hash is salted with the date, so days can't be linked. **The artist's privacy policy should mention visit analytics** (visits and time on page are counted with a random browser id, and no IP address is kept).
- **Cost**: no new service. About 1 request per page view, plus 1 every 30 seconds on screen, to the builder's own route and database.
- **Limits**: visits count from the day this goes live, so earlier fans have no visit to match. A fan who clears their browser, or uses two devices, counts as two visitors.
- **Checked on this computer** (22 Dec): two test visitors on the local Music video funnel, one moving from Watch to "You're in", and one test sign-up through `/api/join`. Stats showed 2 visitors, 3 page views, a 27s average visit, 1 sign-up and 50%, matching the database. Bot, other-site, no-origin and draft-funnel posts saved nothing. RLS: anon and other artists see nothing, and only the service role can write. `npm run test:analytics` passes 11 of 11. tsc and lint are clean.
- **Online** (22 Dec): migration 0006 applied in the Supabase SQL editor (one transaction) and recorded in `supabase_migrations.schema_migrations`. Checked: RLS on, one policy, the track functions run only as the service role, and `funnel_stats` only when signed in.
- **Not done**: the deploy (merge PR #2 to main).

### 23 Dec, sign in from Artist OS

An artist signed in to Artist OS clicks "Funnels" and the builder opens with them signed in. The apps keep separate databases until the merge after launch. Format, settings, rules and go-live steps: `docs/ARTIST-OS-SIGN-IN.md`.

- **Built on this side only**: `/auth/artist-os`, `src/lib/artist-os/`, migration `0008_artist_os_sign_in.sql` and `npm run test:artist-os`. Off until `ARTIST_OS_SIGN_IN_SECRET` is set.
- **Online** (23 Dec): migration 0008 applied in the Supabase SQL editor (one transaction) and recorded in `supabase_migrations.schema_migrations`. Checked: RLS on, no policies, only the service role can use the tables and the function, and the funnel is unchanged.
- **Not done**: the Artist OS side, the secret and the deploy (merge PR #4 to main).

### 24 Dec, online

Migrations 0009 to 0014 applied online in the Supabase SQL editor, in one transaction, and recorded in `supabase_migrations.schema_migrations`. Checked: RLS on every table, signed-out visitors can reach none of the new tables or functions, existing rows unchanged. Fan emails stay off until the Resend keys are set (docs/EMAIL.md).

### 26 Dec, surveys and fan paths

Fan surveys (docs/SURVEYS.md), then the backstage pass, emails by answer, listening parties, applications and AI writing (docs/FAN-PATHS.md).

- **Tried on this computer** as a made-up artist and three made-up fans: join, answer or skip, two weeks of emails (time moved forward), a party from saved spot to replay, applications answered with a yes and a no, and the add-to-calendar buttons. Some at phone width, some at desktop.
- **Not tried**: the real AI (only a pretend one), and email to a real inbox.
- **Online**: migrations 0016 and 0018 applied in the Supabase SQL editor and recorded, then deployed (PR #25). Checked after: the live funnel on both addresses, the new fan pages, and the signed-in screens, by looking only.
- **Not done**: `ANTHROPIC_API_KEY` in Netlify. AI writing stays hidden until it is there.

### 26 Dec, Settings

Jaden couldn't find a settings page: they were split between Connections and the top of Emails, and the sign-in email wasn't shown anywhere.

- **`/settings`** (menu: Settings, in place of Connections). Account, Emails (name, replies, postal address, and the address they're sent from), Phone alerts, Payments, Your fan list, and what's coming (Printful, Kit).
- `/connections` sends people to `/settings`. Stripe's own links stay at `/connections/stripe/…`.
- **Changing a sign-in email** (`src/app/settings/accountActions.ts`): Supabase sends a link to the old and the new inbox, and nothing changes until both are pressed. After the first press they see `/auth/nearly`. The account, its funnels, fans and admin rights go by id, so they stay.
- Who emails are from can still be set on the Emails page, with the same form.

### 26 Dec, Inbox

Jaden: three email addresses "is all too much. There needs to be an inbuilt mailbox in the funnel builder." Details and go-live steps: `docs/INBOX.md`.

- **`/inbox`** (first in the menu, with a count of new ones): fans' replies as conversations, answered from the same page.
- **One address per artist**, on the builder's sending address, changed in Settings. "Replies go to" is gone once the Inbox is on.
- Off until `RESEND_RECEIVE_KEY` is set. **Online and switched on** 26 Dec. **Not tried**: a real email coming in.
- Fans of Jaden see `jaden@jadenwakefield.com`; their replies still land in the Inbox (`src/lib/mail/seen.ts`).

### 27 Dec, Song feedback pages

Jaden wants an email per song, each telling its story with one button to that song's own page: "two buttons, one that says love it, the other one says not for me. Whatever button they press, it says thanks for the feedback. Would you like a custom song or would you like to buy the official merch?"

- **Song feedback starter**: Watch (the video, then the two buttons) and Thanks (custom song, then merch). Both answers go to the same page.
- **A survey with one pick-one question (up to four answers) shows as buttons** on a funnel page, and one press answers it (`oneTap` in `src/lib/surveys/survey.ts`). Longer surveys, applications and `/s/…` links are unchanged.
  - Nobody is asked to join first. A fan's answer is saved to them; anybody else's press is counted in the stats.
  - Fans who've answered stay with the video and can change their answer.
- **"Hide it from fans on your list"** on the Email form. On in this starter.
- Make each song's page from the starter, not by duplicating: a copy shares the first page's survey, so the answers would mix.
