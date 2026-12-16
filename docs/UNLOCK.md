# The /unlock funnel

A coded funnel that sits beside the builder's own funnels. The existing funnels, the editor and the music-video page are untouched.

1. **Listen.** The song snippet must play for `UNLOCK_LISTEN_SECONDS` (30) before step 2 opens. Skipping ahead doesn't count.
2. **Email unlock.** Email plus "listener or artist". The lead is saved, subscribed in Kit and tagged, and the free gift link shows straight away.
3. **Tripwire.** "I'll cover the item, you cover shipping." The address gets Printful's live shipping price. The card is charged through Stripe's Payment Element and saved for later. The order bump is one tick box on the same charge.
4. **One-click upsell.** The upsell is charged to the saved card, with nothing typed again. Accept, decline or a failed card all go to step 5.
5. **Thank you.** The gift and bump links, the physical order's status, the upsell, and what's next.

Address: `/unlock` on the builder (fans.jadenwakefield.com/unlock). On jadenwakefield.com it needs one rule on the site, covered under "On jadenwakefield.com" below.

## Where things are

| What | Where |
|---|---|
| Pages | `src/app/unlock/` (`page.tsx` steps 1–2, `claim/` step 3, `offer/` step 4, `thanks/` step 5) |
| Server functions (one Netlify function each) | `src/app/unlock/api/`: `optin` (Kit), `quote` (Printful shipping), `checkout` (Stripe), `oto` (Stripe off-session), `stripe-webhook` |
| Settings (all from env vars) | `src/unlock/config.ts`, listed in `.env.example` |
| Printer interface | `src/unlock/fulfilment/` (`types.ts` interface, `printful.ts`, `mock.ts`, `index.ts` picks one) |
| After-payment step (paid, printer order, Kit tags) | `src/unlock/settle.ts` |
| Database | `supabase/migrations/0004_unlock_funnel.sql`: `unlock_leads`, `unlock_orders` (server only, RLS on, no browser access) |
| Tests | `npm run test:unlock` |

**To move to a Shopify store later:** add `src/unlock/fulfilment/shopify.ts` implementing `FulfilmentProvider` (shipping quote plus create order), and pick it in `fulfilment/index.ts`. Nothing else changes.

## Money rules

- **The price is worked out on the server**: live shipping, plus handling, plus the bump if ticked. If the price the buyer was shown has changed, the server refuses with "price changed" and nothing is charged.
- **An order row is written before the charge.** Its id goes in the Stripe payment's metadata, so every payment has a fulfilment record.
- **After payment**, the next page and Stripe's webhook both run the same safe step: mark it paid, create the Printful order (`external_id` = order id, so it's never made twice), then tag in Kit.
- **If Printful fails:**
  - The paid order stays in `unlock_orders` with `fulfilment_status = 'failed'` and the reason.
  - The webhook answers 500, so Stripe retries for up to 3 days.
  - To force a retry later: Stripe Dashboard > Developers > Webhooks > the event > **Resend**.
- **The upsell charges once per order** (Stripe idempotency key). If the bank asks for a check, the buyer sees it on the page.
- **Live keys are refused** unless `UNLOCK_LIVE=yes`. The mock printer is refused with live keys.

## Set up in test mode

1. **Database:** run `supabase/migrations/0004_unlock_funnel.sql` once in Supabase (SQL editor).
2. **Stripe (test mode on):**
   - Developers > API keys: copy the `pk_test_...` and `sk_test_...` keys into `NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY` and `STRIPE_SECRET_KEY`.
   - Developers > Webhooks > Add destination:
     - URL: `https://fans.jadenwakefield.com/unlock/api/stripe-webhook`
     - Events: `payment_intent.succeeded` and `payment_intent.payment_failed`
     - Copy the signing secret (`whsec_...`) into `STRIPE_WEBHOOK_SECRET`.
3. **Printful:**
   - Make the product in your Printful store (a "Manual order / API" store works).
   - Open the product and its variant. The variant's id there is `UNLOCK_TRIPWIRE_SYNC_VARIANT_ID`. Use the store variant, not the catalog one.
   - Settings > API: create a private token with Orders and Products access. That's `PRINTFUL_API_TOKEN`.
   - Leave `PRINTFUL_CONFIRM_ORDERS` empty, so orders stay drafts: no charge and nothing printed.
4. **Kit:**
   - Settings > Developer: a v4 API key goes in `KIT_API_KEY`.
   - Tags are created automatically: `unlock: opted in`, `unlock: listener` / `unlock: artist`, `unlock: tripwire buyer`, `unlock: bump buyer`, `unlock: upsell buyer`, `unlock: upsell declined`.
   - In Kit, make an automation: when `unlock: opted in` is added, send the gift email. The page shows the gift link straight away as well.
5. **Meta Pixel:** the Pixel id goes in `NEXT_PUBLIC_META_PIXEL_ID`. Events:
   - Standard: PageView, ViewContent (listen), Lead (opt-in), InitiateCheckout, Purchase (tripwire).
   - Custom: BumpPurchase, UpsellView, UpsellPurchase, UpsellDecline.
   - Add the Pixel to your privacy policy.
6. **The offer:** the `UNLOCK_*` settings in `.env.example`. Prices are US dollars ("9" or "9.50").
7. **Where the settings go:**
   - Netlify > Site configuration > Environment variables. Mark the keys secret. Then redeploy.
   - On this computer, `.env.local`.
   - To try the pages without Printful, set `UNLOCK_FULFILMENT=mock`: a pretend printer, test keys only.

### Test cards (any future date, any CVC, any postcode)

| Card | What it tests |
|---|---|
| 4242 4242 4242 4242 | Pays. The upsell then charges in one click. |
| 4000 0025 0000 3155 | The bank check shows at step 3. After that, the upsell goes through without one. |
| 4000 0027 6000 3184 | The bank check every time, so the upsell shows the check too. |
| 4000 0000 0000 9995 | Declined (insufficient funds): clean message, no charge, no order sent. |

### Test checklist

- [ ] The snippet gate opens only after it has played, and skipping ahead doesn't open it.
- [ ] The email shows up in Kit with the right tags. The gift link opens.
- [ ] An Australian and a US address give different shipping (Printful's real rates).
- [ ] Paying with and without the bump: the Stripe amount matches the page, and a Printful **draft** order exists.
- [ ] The upsell accepted shows as a second payment on the same Stripe customer, with no card typed.
- [ ] The upsell declined goes to thank-you, with no charge.
- [ ] A declined card shows a message, with no order and no charge.
- [ ] Closing the tab right after paying: the webhook still creates the Printful draft. Check Stripe > Webhooks shows 200.
- [ ] `unlock_orders` in Supabase has the paid row and its `fulfilment_order_id`.

## Going live (after the tests pass)

1. In Stripe live mode, copy the live keys and make the same webhook again in live mode. Its secret is different.
2. In Netlify, put in the live `sk_live_`, `pk_live_` and `whsec_` values, and set `UNLOCK_LIVE=yes`.
3. Set `PRINTFUL_CONFIRM_ORDERS=yes` so paid orders go straight to print. Printful charges your card on file.
4. Make sure `UNLOCK_FULFILMENT` is empty (Printful).
5. Redeploy. Do one real purchase with your own card, then refund it in Stripe.

## On jadenwakefield.com

The site sends unknown addresses to the builder's funnels (`/* → /f/:splat`). `/unlock` needs its own two rules **above** that catch-all in the site's `netlify.toml`:

```toml
[[redirects]]
  from = "/unlock"
  to = "https://fans.jadenwakefield.com/unlock"
  status = 200

[[redirects]]
  from = "/unlock/*"
  to = "https://fans.jadenwakefield.com/unlock/:splat"
  status = 200
```

"unlock" is a reserved name in the builder, so no builder funnel can take that address.

## Costs

- No new monthly services.
- **Stripe:** its fee per payment.
- **Printful:** you pay for each order (the item plus shipping). The buyer's shipping covers the shipping part.
- **Kit:** free plan up to its subscriber limit.
- **Netlify:** functions run within the free allowance at this size.

## Not included

- The upsell is digital or a service. A physical upsell would need a second printer order and its own shipping.
- Rate limits are per running copy of each function, plus a cap of 8 checkout tries an hour per lead. Stripe Radar handles card testing beyond that.
