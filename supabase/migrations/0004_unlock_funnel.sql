-- The /unlock funnel (src/unlock, src/app/unlock): listen, email, tripwire,
-- one-click upsell, thank-you. Separate from the builder's own funnels and fans.
--
-- Only the server touches these tables (service-role key, which skips RLS).
-- RLS is on with no policies, and anon/authenticated have no grants, so the
-- browser can never read or write them.
--
-- Money rule: an order row is written BEFORE the card is charged (status
-- 'pending_payment', its id in the PaymentIntent's metadata), so a paid
-- payment always has a fulfilment record, even if Printful is down.

create table public.unlock_leads (
  id uuid primary key default gen_random_uuid(),
  token text not null unique,               -- random, in the page address after opt-in
  email text not null check (char_length(email) <= 254),
  segment text not null check (segment in ('listener', 'artist')),
  consent_text text not null,
  kit_status text not null default 'pending' check (kit_status in ('pending', 'ok', 'failed', 'skipped')),
  kit_error text,
  created_at timestamptz not null default now()
);

create table public.unlock_orders (
  id uuid primary key default gen_random_uuid(),
  token text not null unique,               -- random, in the page address after checkout
  lead_id uuid not null references public.unlock_leads (id),
  email text not null,
  status text not null default 'pending_payment' check (status in ('pending_payment', 'paid')),
  currency text not null,
  shipping_cents integer not null check (shipping_cents >= 0),
  handling_cents integer not null check (handling_cents >= 0),
  bump boolean not null,
  bump_cents integer not null check (bump_cents >= 0),
  total_cents integer not null check (total_cents > 0),
  shipping_method text not null,
  shipping_name text,
  recipient jsonb not null,
  stripe_customer_id text not null,
  payment_intent_id text unique,
  payment_method_id text,
  paid_at timestamptz,
  fulfilment_provider text not null,
  fulfilment_status text not null default 'pending' check (fulfilment_status in ('pending', 'created', 'failed')),
  fulfilment_order_id text,
  fulfilment_error text,
  fulfilment_attempts integer not null default 0,
  kit_tagged boolean not null default false,
  oto_status text check (oto_status in ('accepted', 'declined', 'requires_action', 'failed')),
  oto_cents integer,
  oto_payment_intent_id text unique,
  oto_error text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index unlock_orders_lead_idx on public.unlock_orders (lead_id);
create index unlock_orders_fulfilment_failed_idx on public.unlock_orders (created_at) where fulfilment_status = 'failed';

alter table public.unlock_leads enable row level security;
alter table public.unlock_orders enable row level security;
revoke all on public.unlock_leads from anon, authenticated;
revoke all on public.unlock_orders from anon, authenticated;
