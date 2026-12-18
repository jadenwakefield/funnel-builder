-- Each artist's own accounts (docs/SPEC.md, "Multi-artist /unlock").
-- Phase A: Stripe Connect (a Standard-style account the artist owns).
-- Printful and Kit columns come with phases D and E.
--
-- The artist reads their own row. Only the server writes (service-role key),
-- because the Stripe account id must come from Stripe, never the browser.

create table public.artist_connections (
  artist_id uuid primary key references auth.users (id) on delete cascade,
  stripe_account_id text unique check (stripe_account_id ~ '^acct_[A-Za-z0-9]+$'),
  stripe_charges_enabled boolean not null default false,
  stripe_details_submitted boolean not null default false,
  stripe_connected_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.artist_connections enable row level security;
revoke all on public.artist_connections from anon, authenticated;
grant select on public.artist_connections to authenticated;
create policy connections_own_select on public.artist_connections
  for select to authenticated using (artist_id = (select auth.uid()));
