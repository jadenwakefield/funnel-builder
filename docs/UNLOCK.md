# Unlock pages

A fan listens to a song, then enters their email. Everything after that is optional. Each artist makes their own pages in the builder, under **Unlock pages** and **Offers**. The builder's funnels and editor are separate and untouched.

**All an unlock page needs is a song snippet, a title and a web address.** No Stripe, Printful, Kit or gift.

## What fans see

| The artist picks | Fans get |
|---|---|
| **Nothing yet** | Listen → email → "You're in" |
| **A free download** | Listen → email → the download |
| **A free physical item** | Listen → email → (an extra free download, if set) → the item, paying shipping and handling |
| **Paid extras** (with any of these) | Up to 3 add-ons at one checkout, then a one-click upsell → thank you |

- Skipping ahead in the song doesn't count towards the listening time.
- An offer that can't be delivered yet is hidden, and the artist sees why on the page's settings. The page still works and still collects emails:
  - Physical items need a connected printer (phase D).
  - Anything paid needs the artist's Stripe, under **Connections**.
- Fans go into the builder's **Fans** list, with the page's name, and into the spreadsheet download. Kit comes in phase E.
- A draft opens only for its own artist. Trying a draft doesn't add a fan.

**Address:** `fans.jadenwakefield.com/unlock/{your choice}`.

## Where things are

| What | Where |
|---|---|
| The artist's screens | `src/app/offers/`, `src/app/unlocks/` (not under `/unlock`, which is public); saving in `src/app/actions/unlocks.ts` |
| Fans' pages | `src/app/unlock/[slug]/`: listen and join, `claim`, `offer`, `thanks` |
| Server functions | `src/app/unlock/api/`: `optin`, `quote` (shipping), `checkout`, `oto` (upsell) |
| What to show, and the cart | `src/unlock/flow.ts` |
| Form checks | `src/unlock/forms.ts` |
| Loading a page | `src/unlock/config.ts` |
| After-payment step | `src/unlock/settle.ts` |
| Printer interface | `src/unlock/fulfilment/` (only the pretend printer is switched on until phase D) |
| Database | Migrations `0004`, `0005`, `0007`: `unlock_offers`, `unlock_funnels` (own rows only), `unlock_leads`, `unlock_orders` (server only) |
| Tests | `npm run test:unlock`, and `npm run test:rls` for the database rules |

Song snippets are MP3 or M4A, up to 4 MB, because Netlify refuses bigger uploads. A direct link to a file also works.

## Money rules

- **Money goes to the artist's own Stripe account.** There's no platform fee. The saved card lives on that account too.
- **The price is worked out on the server.** If it changed since the buyer saw it, nothing is charged.
- **An order row is written before the charge**, with a copy of what was bought. Later edits to an offer don't change old orders.
- **After payment**, the next page and Stripe's webhook both run the same safe step: mark it paid, then make the printer's order (never twice).
- **"You haven't been charged" shows only when Stripe says so.** If we can't tell, the page says to wait and not pay again.
- **The upsell charges once per order.** If the bank asks for a check, the buyer sees it on the page. An upsell can't be a physical item.
- **The card is saved only when there's an upsell.**
- **Live keys are refused** unless `UNLOCK_LIVE=yes`. The pretend printer is refused with live keys.

## Put it online to collect emails

1. Run migrations `0004`, `0005` and `0007` online, in that order (`0006` is already there).
2. Merge and deploy.
3. In the builder: **Unlock pages > New unlock page**. Upload the snippet, pick the address, leave "Nothing yet" selected, save, **Preview**, then **Go live**.

To use jadenwakefield.com/unlock/... as well, see the last section.

## Selling, in test mode

1. `STRIPE_SECRET_KEY` and `NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY` (test keys) in Netlify and `.env.local`.
2. Stripe > Webhooks > Add destination > events from **Connected accounts**:
   - URL: `https://fans.jadenwakefield.com/api/stripe/connect-webhook`
   - Events: `account.updated`, `account.application.deauthorized`, `payment_intent.succeeded`, `payment_intent.payment_failed`
   - The signing secret goes in `STRIPE_CONNECT_WEBHOOK_SECRET`.
3. The artist connects Stripe under **Connections**.
4. For physical items on this computer, set `UNLOCK_FULFILMENT=mock`: a pretend printer.

### Test cards (any future date, any CVC, any postcode)

| Card | What it tests |
|---|---|
| 4242 4242 4242 4242 | Pays. The upsell then charges in one click. |
| 4000 0025 0000 3155 | The bank check shows at step 3. After that, the upsell goes through without one. |
| 4000 0027 6000 3184 | The bank check every time, so the upsell shows the check too. |
| 4000 0000 0000 9995 | Declined (insufficient funds): clean message, no charge, no order sent. |

### Still to test

- [ ] The webhook: close the tab right after paying, and the order should still turn to paid. It needs an online address.
- [ ] Cards that ask for a bank check, and declined cards, on the new pages.

## Going live with payments

1. Put the live Stripe keys in Netlify, make the same webhook in live mode, and set `UNLOCK_LIVE=yes`.
2. Make sure `UNLOCK_FULFILMENT` is empty.
3. Redeploy. The artist connects Stripe again: test connections don't carry over.
4. Do one real purchase, then refund it in Stripe.

## On jadenwakefield.com

The site sends unknown addresses to the builder's funnels (`/* → /f/:splat`). Unlock pages need their own rule **above** that catch-all in the site's `netlify.toml`:

```toml
[[redirects]]
  from = "/unlock/*"
  to = "https://fans.jadenwakefield.com/unlock/:splat"
  status = 200
```

"unlock" is a reserved name in the builder, so no builder funnel can take that address.

## Not included yet

- Unlock pages aren't counted in **Stats**. Sign-ups are.
- Printful (phase D) and Kit (phase E).
- Rate limits are per running copy of each function, plus 8 checkout tries an hour per fan and 20 sign-ups an hour per connection to a page.
