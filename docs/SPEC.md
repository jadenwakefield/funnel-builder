# Funnel Builder: spec

Status: **draft, waiting for Jaden's approval** (6 Dec 2026).

A drag-and-drop builder for artist funnels. An artist builds a funnel as a set of steps (pages), puts any blocks they want on each page, publishes it to a public link, and collects opted-in fan emails. Built as its own app first so Jaden can fine-tune it, then merged into Artist OS as plan step K (and K2 for checkout).

Go High Level's funnel builder is the reference for **structure and features only**. No design, copy or assets are copied from it.

---

## 1. Goals and rules

1. **Email capture first.** Version 1 must let an artist build a page with an email form, publish it, and collect opted-in contacts.
2. **Phones first.** Fans open published pages on phones. Every block must work at 375px wide. The editor is for a laptop, but must not break on a phone.
3. **Same stack as Artist OS** so the merge is a copy, not a rewrite: Next.js 16 App Router, Tailwind 4, Supabase (Postgres, RLS on every table, magic-link auth, storage), TypeScript. Stripe and Resend later.
4. **Artist owns every row.** Every table has `artist_id`. The server takes it from the session, never from the browser.
5. **Spam Act 2003.** Opt-in only, double opt-in, consent box never pre-ticked, a working unsubscribe link in every email, unsubscribes respected. Same rules as Artist OS `fan_contacts` (migrations 0005, 0017, 0018).
6. **Easy to tweak.** One folder per block. Adding or changing a block touches that folder and one line in a registry, nothing else.
7. **What you see is what fans get.** The editor canvas and the public page use the same renderer.
8. **Artist-facing copy:** Australian spelling, plain short sentences, no hype.

---

## 2. How it fits together

```
Funnel  (e.g. "Midnight single")          → /f/midnight
 ├─ Step 1: Listen   (page)                → /f/midnight          (first step)
 ├─ Step 2: Check your inbox (page)        → /f/midnight/inbox
 ├─ Step 3: Your gift (page)               → /f/midnight/gift
 └─ Step 4: Checkout (later, K2)           → /f/midnight/checkout
       └─ Step 5: Hoodie upsell (later)
```

- A **funnel** is an ordered list of **steps**.
- A **step** is a page with an ordered list of **blocks**. (Later step types: checkout, upsell, downsell.)
- A **block** is one thing on the page: heading, song player, form, and so on.
- Buttons and forms move the fan between steps ("go to next step", "go to step X").

### Layout model (simpler than GHL on purpose)

GHL nests Section → Row → Column → Element. That is powerful but fiddly on a phone. Here:

- A page is a **single column list of blocks**, top to bottom.
- A **Columns** block holds 2 or 3 columns, each with its own list of blocks. Columns stack into one column below 640px.
- A **Section** block is a coloured or image background band that holds a list of blocks (for hero areas).
- Nesting stops at one level: no columns inside columns.

This covers almost every funnel page and keeps drag and drop predictable.

---

## 3. Blocks

Every block has the same shape:

```ts
type Block = {
  id: string;              // nanoid, stable across saves
  type: BlockType;         // "heading" | "text" | ...
  props: object;           // content, checked by the block's zod schema
  style: BlockStyle;       // shared, limited style options (below)
  visibility?: Visibility; // conditions (section 4)
  children?: Block[][];    // only Columns (one list per column) and Section (one list)
};
```

**Shared style options** (kept small so pages stay tidy on phones): alignment (left, centre), spacing above and below (none, S, M, L), width (narrow, normal, full), background (none, theme surface, theme accent, image), text colour (theme text, theme muted, theme accent), hide on phone / hide on desktop. No free pixel positioning.

**Theme** is per funnel: background, surface, text, accent colours, heading font, body font, corner roundness. Blocks only use theme tokens, so changing the theme restyles the whole funnel.

### Version 1 blocks

| Block | What the artist sets | Notes |
|---|---|---|
| **Heading** | Text, level (big, medium, small) | |
| **Text** | Paragraphs with bold, italic and links | Stored as a small markdown subset, rendered safely (no raw HTML) |
| **Image** | Upload, alt text, optional link | Resized on upload; lazy-loaded |
| **Video** | YouTube or Vimeo link, or uploaded MP4; autoplay muted on/off | YouTube via `youtube-nocookie.com` (same as Artist OS) |
| **Music player** | Uploaded audio file (MP3/AAC), title, cover art, "play from" time | Our own player, so the page knows how long the song has played. Optional, can go anywhere on the page |
| **Button** | Label, action: next step, go to step X, open link, scroll to block, download gift | |
| **Email form** | Fields (email always; name and city optional), button label, consent text, where to go after (step) | Consent box is required and never pre-ticked. Hidden honeypot field against bots |
| **Countdown** | Fixed date and time, or "N minutes from when this fan first opens the page"; what happens at zero (hide, show text, go to step) | Fixed dates show in the fan's own time zone |
| **Gift** | File (PDF, ZIP, WAV, etc.), title, cover, who can get it: anyone, or only fans who confirmed their email | Gift files are private; downloads go through a server link that checks the rule (section 6) |
| **Offer card** | Picture, name, price, short text, button (to a link in v1, to checkout in K2) | In Artist OS this reads from the artist's `offers` table |
| **Spacer / divider** | Height, or a line | |
| **Columns** | 2 or 3 columns, ratio | Stacks on phones |
| **Section** | Background colour or image, padding | Holds other blocks |

### Later blocks (not v1)

Social links, testimonial/quote, FAQ (accordion), tour dates, Spotify/Apple pre-save, image gallery, progress bar, popup, custom HTML/embed (risky: needs sandboxing), reusable global header/footer.

---

## 4. Conditions (show a block only after something happens)

Any block can have a **Visibility** rule. Until the rule is met the block is hidden; when it is met the block fades in and stays shown for that fan (remembered for the visit).

```ts
type Visibility = {
  show: "always" | "when";
  rules: Rule[];            // all must be true (AND) in v1
  keepShown: boolean;       // default true
};

type Rule =
  | { kind: "audio_played";  blockId: string; seconds: number }   // music player played N seconds (total listening, not position)
  | { kind: "video_played";  blockId: string; seconds: number }   // our MP4 or YouTube player
  | { kind: "time_on_page";  seconds: number }
  | { kind: "joined" }                                            // this fan submitted an email form in this funnel
  | { kind: "countdown_ended"; blockId: string }
  | { kind: "clicked";       blockId: string };                   // a button was pressed
```

Example: "show the gift button after the song has played 30 seconds" = Gift block, show when `audio_played(songBlock, 30)`.

- Listening time counts seconds actually played, so skipping ahead doesn't unlock it.
- In the editor a hidden block shows faded with a small label ("Shows after 30s of the song") and a "preview as unlocked" switch.
- **Conditions are a page experience, not security.** Anything that must stay locked (gift files) is also checked on the server (section 6).
- Later: OR groups, device rules, URL/UTM rules ("came from an Instagram ad").

---

## 5. The editor

Three panels, like most page builders:

```
┌──────────────┬───────────────────────────────┬────────────────┐
│ Steps        │  [Phone | Tablet | Desktop]   │ Block settings │
│  1 Listen  ● │                               │  Content       │
│  2 Inbox     │       the page canvas         │  Style         │
│  3 Gift      │   (click a block to select,   │  Visibility    │
│ + Add step   │    drag to reorder)           │                │
│──────────────│                               │                │
│ Add a block  │                               │                │
│  Heading     │                               │                │
│  Text  ...   │                               │                │
└──────────────┴───────────────────────────────┴────────────────┘
 Top bar: funnel name · Saved ✓ · Undo / Redo · Preview · Publish
```

- **Add**: click a block in the left list (adds under the selected block) or drag it onto the canvas.
- **Reorder**: drag, or the up/down buttons on the selected block (keyboard friendly). Drag and drop uses `@dnd-kit` (works with mouse, touch and keyboard).
- **Edit**: right panel, three tabs: Content (the block's own fields), Style (shared options), Visibility (conditions).
- **Also**: duplicate, delete, undo/redo, copy a block to another step.
- **Device toggle**: phone (375px), tablet (768px), desktop. Phone is the default view.
- **Autosave** of the draft every few seconds. Publishing is a separate, deliberate button.
- **Preview** opens the draft in a new tab exactly as fans will see it (signed-in artist only).
- On a phone the editor shows the canvas and opens settings as a bottom sheet. It is usable for small fixes, not for building.

### Code layout (so Jaden can tweak it)

```
src/blocks/
  registry.ts            ← one line per block
  heading/
    schema.ts            ← zod props + defaults + label + icon
    Render.tsx           ← used by the canvas AND the public page
    Settings.tsx         ← the Content tab (mostly generated from a field list)
  music-player/ ...
src/editor/              ← canvas, panels, drag and drop, undo, autosave
src/runtime/             ← public page: renderer, conditions engine, player events
```

Adding a block = new folder + one registry line. Field lists in `schema.ts` drive most settings forms, so a new option is often one line.

---

## 6. Publish flow and public pages

1. The editor saves to the step's **draft** (`funnel_steps.draft`, jsonb).
2. **Publish** checks the funnel (every step has a slug, forms point at a real step, conditions point at blocks that exist, gift files exist), then copies each step's draft to `published`, and saves a snapshot in `funnel_step_versions` (so an older version can be restored later).
3. Fans only ever see published content. Unpublish takes the funnel offline (shows a plain "not available" page).
4. **Public URLs** in this app: `/f/{funnel-slug}` (first step) and `/f/{funnel-slug}/{step-slug}`. Slugs are lowercase letters, numbers and dashes, unique per funnel; funnel slugs unique across the app. Later: the artist's own domain.
5. Public pages are server-rendered from the published JSON (fast first load on phones), with small client parts for the player, conditions, form and countdown. Each step has a page title, description and share image.
6. **Visitor tracking** (no personal data): a random visitor id cookie, and events (`view`, `signup`, `confirm`, `gift_download`, `click`, `unlock`) for simple per-step numbers in the builder. Meta Pixel/Conversions API is plan step M, not here.

### Email capture (version 1, the priority)

```
Fan fills the form (email, consent ticked)
  → server action (never the browser) calls funnel_signup() with the service key
  → status "confirm": send confirmation email (Resend; logged only when EMAIL_DRY_RUN=1)
  → fan goes to the form's "after" step (e.g. "Check your inbox")
Fan presses the button in the email
  → /confirm/{token} → fan_confirm(token) → contact is subscribed
  → redirect to the funnel's "after confirming" step (e.g. the gift page)
Every email has /unsubscribe/{token} (one click, works without signing in)
  plus List-Unsubscribe headers.
```

Same protections as Artist OS 0017/0018: consent required, email checked, one confirmation email per address per hour, a cap on sign-ups per page per 10 minutes, tokens only ever in the fan's inbox, links work once and expire after 7 days, someone who unsubscribed can rejoin only by confirming again. Added here: a honeypot field, and the consent text the fan saw is saved with the contact (proof of consent).

**Gift delivery.** The Gift block's rule "only fans who confirmed" means the download link goes through `/gift/{id}`, which checks a signed cookie set by `/confirm/{token}` and then sends a short-lived signed storage URL. "Anyone" gifts skip the check.

**Contacts screen** in the builder: everyone who joined through the artist's funnels, with status (waiting to confirm, subscribed, unsubscribed), which funnel and step, date. Search and CSV export (subscribed only by default).

---

## 7. Data model

All tables: RLS on in the same migration, artist reads and writes own rows (`artist_id = auth.uid()`). Public visitors never read tables directly: public pages and sign-ups go through the server, using `security definer` functions or the service key on the server only. Coach access follows Artist OS rules at merge time (`coach_can_read(artist_id)`).

### Version 1

```sql
-- Stand-in for Artist OS profiles (in Artist OS this table already exists).
profiles (user_id pk → auth.users, artist_name, created_at)

funnels (
  id uuid pk, artist_id → profiles,
  name text, slug text unique check (slug ~ '^[a-z0-9-]+$'),
  status text check in ('draft','published','archived') default 'draft',
  theme jsonb,                -- colours, fonts, roundness
  settings jsonb,             -- after_confirm_step_id, sender name, sequence_id (later)
  published_at timestamptz, created_at, updated_at
)

funnel_steps (
  id uuid pk, funnel_id → funnels on delete cascade, artist_id → profiles,
  position int, name text, slug text,
  type text check in ('page') default 'page',   -- K2 adds 'checkout','upsell','downsell'
  draft jsonb not null default '{"blocks":[]}',
  published jsonb,            -- null until first publish
  seo jsonb,                  -- title, description, share image
  config jsonb,               -- per-type settings (K2: checkout/upsell config)
  updated_at, unique (funnel_id, slug), unique (funnel_id, position) deferrable
)

funnel_step_versions (id, step_id → funnel_steps, artist_id, content jsonb, published_at)

assets (
  id, artist_id, kind check in ('image','audio','video','file'),
  bucket text, path text, name, mime, size_bytes, created_at
)
-- Storage buckets: funnel-media (public: images, audio, video)
--                  funnel-gifts (private: signed URLs only)

-- Copied from Artist OS (0005 + 0017 + 0018) so the merge is a no-op,
-- plus three new columns that Artist OS will gain at merge time.
fan_contacts (
  id, artist_id, name, email, phone, city,
  opted_in_at not null, confirmed_at, unsubscribed_at,
  unsubscribe_token unique, source,           -- 'funnel:{slug}'
  funnel_id → funnels on delete set null,     -- new
  step_id → funnel_steps on delete set null,  -- new
  consent_text text,                          -- new: what the fan agreed to
  created_at, unique (artist_id, lower(email))
)
fan_confirmations (contact_id pk, token unique, sent_at)  -- no policies; functions only

funnel_events (
  id bigint identity, artist_id, funnel_id, step_id, block_id text,
  visitor_id text, type text, created_at
)  -- insert by server only; artist reads own
```

Functions: `get_published_step(funnel_slug, step_slug)` (public, returns published JSON + theme only), `funnel_signup(...)` (service role only, returns the token), `fan_confirm(token)`, `fan_unsubscribe(token)`, `publish_funnel(funnel_id)` (artist; validates and copies drafts in one transaction).

### Later: checkout and upsells (K2, needs Stripe; designed now, not built)

```sql
-- Products: reuse Artist OS offers (name, type, price, currency, image).
offer_variants (id, offer_id, artist_id, label 'M / Black', stock int null, price_override)

-- Step config for type = 'checkout':
--   { offer_id, variant_required, bumps: [{ offer_id, label, price }], collect_shipping }
-- Step config for type = 'upsell' | 'downsell':
--   { offer_id, accept_goes_to: step_id, decline_goes_to: step_id }

orders (
  id, artist_id, funnel_id, contact_id → fan_contacts null,
  stripe_customer_id, stripe_payment_intent_id unique, status, currency,
  total_cents, shipping jsonb, created_at
)
order_items (id, order_id, artist_id, offer_id, variant_id, kind check in ('main','bump','upsell','downsell'), amount_cents)
stripe_events (id text pk, type, received_at)   -- webhook idempotency
```

How it will work: checkout saves the card on a Stripe customer, so a later upsell ("add the hoodie") is charged with one click (off-session PaymentIntent, falling back to the bank's check if needed). Each paid order also writes a row to Artist OS `sales`. Jaden's existing `funnel-engine` repo already does bump + one-click upsell with Stripe and is the working reference for this part.

### Merging into Artist OS (step K)

- `funnels`, `funnel_steps`, `funnel_step_versions`, `assets`, `funnel_events` move over as new numbered migrations.
- `fan_contacts` gains `funnel_id`, `step_id`, `consent_text`. `fan_confirmations` and the functions already exist there; `funnel_signup` is added next to `landing_signup`.
- Existing `landing_pages` rows are converted into one-step funnels, then the old page is retired.
- `profiles` here is dropped in favour of Artist OS `profiles`. Funnels show only for artists with the feature flag on.

---

## 8. What's in version 1 and what's later

**Version 1a (this session):** spec; app scaffold; editor working on local data: add, reorder (drag and buttons), edit, duplicate, delete blocks; steps list; phone/tablet/desktop preview; all v1 blocks render (form not yet connected).

**Version 1b:** Supabase (migrations, RLS, magic-link sign-in), save and load funnels, autosave, publish, public pages at `/f/...`, image/audio uploads.

**Version 1c:** email capture end to end (sign-up, confirmation email, confirm, unsubscribe, contacts screen and CSV), conditions engine on public pages, gift downloads, per-step numbers, a starter funnel ("Song → inbox → gift"), RLS tests, a 375px check of every block.

**Later:** K2 checkout, order bumps and upsells (Stripe); templates Jaden designs; email sequences hook (step L); Meta Pixel (step M); own domains; A/B split tests; restore an older version; more blocks (section 3); OR conditions and UTM rules; popups.

---

## 9. Questions for Jaden

1. **Gift timing.** Should the gift be given only after the fan confirms their email (cleaner list, my recommendation), or straight after they enter it? The Gift block supports both; this sets the starter funnel.
2. **Database for the standalone app.** Run Supabase locally in Docker (no account needed, Docker is already installed; my recommendation for now), or a new free Supabase project you create?
3. **Song player.** Timing conditions need our own player with an uploaded audio file. Spotify/Apple embeds can be added as blocks but can't unlock things. OK?
4. **Go High Level.** Are there specific GHL screens you want matched (e.g. how it adds blocks, or its funnel step list)? I've worked from how GHL's builder is structured, not from your account.
