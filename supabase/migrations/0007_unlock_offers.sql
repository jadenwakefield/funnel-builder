-- 0007: each artist's own offers and /unlock/{slug} pages (docs/SPEC.md, phase B).
-- Every offer is optional: a page with no offer at all just collects emails.
-- Rules:
--   * RLS on. Artists read and write their own offers and pages only; the
--     artist id is filled from the session, never from the browser.
--   * Going live is done by the server (status isn't in the artist's grants),
--     after it has checked the page is ready.
--   * Fans never read these tables. The server sends them only what they may
--     see: download links stay out until they're earned.

create table public.unlock_offers (
  id uuid primary key default gen_random_uuid(),
  artist_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  kind text not null check (kind in ('physical', 'digital', 'service')),
  name text not null check (char_length(btrim(name)) between 1 and 120),
  description text not null default '' check (char_length(description) <= 600),
  -- What it costs as an add-on or upsell. Not used when it's the free offer.
  price_cents integer not null default 0 check (price_cents = 0 or price_cents between 50 and 1000000),
  image_url text check (image_url ~ '^https?://' and char_length(image_url) <= 1000),
  download_url text check (download_url ~ '^https://' and char_length(download_url) <= 1000),
  service_note text check (char_length(service_note) <= 600),
  printful_variant_id text check (printful_variant_id ~ '^[0-9]{1,15}$'),
  handling_cents integer not null default 0 check (handling_cents between 0 and 100000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (kind <> 'digital' or download_url is not null),
  check (kind <> 'service' or char_length(btrim(service_note)) > 0),
  unique (id, artist_id)
);
create index unlock_offers_artist_idx on public.unlock_offers (artist_id, created_at);

create table public.unlock_funnels (
  id uuid primary key default gen_random_uuid(),
  artist_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  slug text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and char_length(slug) between 2 and 60 and slug not in ('api', 'claim', 'offer', 'thanks')),
  status text not null default 'draft' check (status in ('draft', 'live')),
  artist_name text not null check (char_length(btrim(artist_name)) between 1 and 80),
  song_title text not null check (char_length(btrim(song_title)) between 1 and 120),
  label text not null default '' check (char_length(label) <= 60),
  audio_url text check (audio_url ~ '^https?://' and char_length(audio_url) <= 1000),
  listen_seconds integer not null default 30 check (listen_seconds between 5 and 300),
  pixel_id text check (pixel_id ~ '^[0-9]{5,20}$'),
  free_offer_id uuid,
  gift_offer_id uuid,
  upsell_offer_id uuid,
  -- In the order shown. The server only loads this artist's own offers, so an
  -- id that's been deleted (or isn't theirs) is simply not shown.
  bump_offer_ids uuid[] not null default '{}' check (cardinality(bump_offer_ids) <= 3),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (status = 'draft' or audio_url is not null),
  -- Only the artist's own offers. Deleting an offer empties the slot.
  foreign key (free_offer_id, artist_id) references public.unlock_offers (id, artist_id) on delete set null (free_offer_id),
  foreign key (gift_offer_id, artist_id) references public.unlock_offers (id, artist_id) on delete set null (gift_offer_id),
  foreign key (upsell_offer_id, artist_id) references public.unlock_offers (id, artist_id) on delete set null (upsell_offer_id)
);
create index unlock_funnels_artist_idx on public.unlock_funnels (artist_id, created_at);
create index unlock_funnels_free_idx on public.unlock_funnels (free_offer_id, artist_id);
create index unlock_funnels_gift_idx on public.unlock_funnels (gift_offer_id, artist_id);
create index unlock_funnels_upsell_idx on public.unlock_funnels (upsell_offer_id, artist_id);

alter table public.unlock_offers enable row level security;
alter table public.unlock_funnels enable row level security;
revoke all on public.unlock_offers, public.unlock_funnels from anon, authenticated;

grant select, delete on public.unlock_offers, public.unlock_funnels to authenticated;
grant insert (kind, name, description, price_cents, image_url, download_url, service_note, printful_variant_id, handling_cents),
      update (kind, name, description, price_cents, image_url, download_url, service_note, printful_variant_id, handling_cents, updated_at)
  on public.unlock_offers to authenticated;
grant insert (slug, artist_name, song_title, label, audio_url, listen_seconds, pixel_id, free_offer_id, gift_offer_id, upsell_offer_id, bump_offer_ids),
      update (slug, artist_name, song_title, label, audio_url, listen_seconds, pixel_id, free_offer_id, gift_offer_id, upsell_offer_id, bump_offer_ids, updated_at)
  on public.unlock_funnels to authenticated;

create policy unlock_offers_own on public.unlock_offers for all to authenticated
  using (artist_id = (select auth.uid())) with check (artist_id = (select auth.uid()));
create policy unlock_funnels_own on public.unlock_funnels for all to authenticated
  using (artist_id = (select auth.uid())) with check (artist_id = (select auth.uid()));

-- Leads and orders belong to an artist and a page. (Nullable only because rows
-- made while testing 0004 have neither; the server always fills them.)
alter table public.unlock_leads
  add column funnel_id uuid references public.unlock_funnels (id) on delete set null,
  add column artist_id uuid references auth.users (id) on delete cascade,
  add column ip_hash text;
create index unlock_leads_funnel_idx on public.unlock_leads (funnel_id);
create index unlock_leads_artist_idx on public.unlock_leads (artist_id);
create index unlock_leads_ip_idx on public.unlock_leads (ip_hash, created_at);

-- What was bought is copied onto the order, so editing or deleting an offer
-- later never changes what a buyer paid for.
alter table public.unlock_orders rename column bump_cents to items_cents;
alter table public.unlock_orders
  drop column bump,
  add column funnel_id uuid references public.unlock_funnels (id) on delete set null,
  add column artist_id uuid references auth.users (id) on delete cascade,
  add column stripe_account_id text check (stripe_account_id ~ '^acct_[A-Za-z0-9]+$'),
  add column items jsonb not null default '[]'::jsonb,
  add column upsell jsonb,
  alter column shipping_method drop not null,
  alter column recipient drop not null,
  alter column fulfilment_provider drop not null,
  drop constraint unlock_orders_fulfilment_status_check,
  add constraint unlock_orders_fulfilment_status_check check (fulfilment_status in ('none', 'pending', 'created', 'failed'));
create index unlock_orders_funnel_idx on public.unlock_orders (funnel_id);
create index unlock_orders_artist_idx on public.unlock_orders (artist_id);

-- Fans from an unlock page join the same Fans list as everyone else.
alter table public.fan_contacts add column unlock_funnel_id uuid references public.unlock_funnels (id) on delete set null;
create index fan_contacts_unlock_idx on public.fan_contacts (unlock_funnel_id);

-- unlock_join: a fan enters their email. Saves the lead, and on a live page
-- the fan too (a draft is only ever the artist testing). The artist comes from
-- the page, never the browser. Joining again is a fresh yes, as in fan_join().
create function public.unlock_join(p_funnel_id uuid, p_token text, p_email text, p_segment text, p_consent text, p_ip_hash text)
returns public.unlock_leads
language plpgsql security definer set search_path = '' as $$
declare
  v_f public.unlock_funnels;
  v_lead public.unlock_leads;
  v_email text := lower(btrim(p_email));
begin
  select * into v_f from public.unlock_funnels f where f.id = p_funnel_id;
  if v_f.id is null then raise exception 'page not found' using errcode = 'P0002'; end if;

  if p_ip_hash is not null and (
    select count(*) from public.unlock_leads l where l.ip_hash = p_ip_hash and l.created_at > now() - interval '1 hour'
  ) >= 20 then
    raise exception 'too many sign-ups' using errcode = 'P0001';
  end if;

  insert into public.unlock_leads (token, email, segment, consent_text, kit_status, funnel_id, artist_id, ip_hash)
  values (p_token, v_email, p_segment, p_consent, 'skipped', v_f.id, v_f.artist_id, p_ip_hash)
  returning * into v_lead;

  if v_f.status = 'live' then
    insert into public.fan_contacts as c (artist_id, email, consent_text, source, unlock_funnel_id, ip_hash)
    values (v_f.artist_id, v_email, p_consent, 'unlock', v_f.id, p_ip_hash)
    on conflict (artist_id, email) do update set
      consent_text = excluded.consent_text,
      opted_in_at = case when c.unsubscribed_at is not null then now() else c.opted_in_at end,
      unsubscribed_at = null,
      unlock_funnel_id = excluded.unlock_funnel_id,
      ip_hash = excluded.ip_hash,
      last_joined_at = now();
  end if;
  return v_lead;
end $$;
revoke execute on function public.unlock_join(uuid, text, text, text, text, text) from public, anon, authenticated;
grant execute on function public.unlock_join(uuid, text, text, text, text, text) to service_role;

-- Song snippets go in the same bucket as photos, in the artist's own folder.
update storage.buckets
   set allowed_mime_types = array['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'audio/mpeg', 'audio/mp4']
 where id = 'media';
