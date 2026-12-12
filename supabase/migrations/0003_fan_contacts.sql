-- 0003: fans who join from a funnel's email form.
-- Decided 12 Dec (Jaden): single opt-in. Pressing the button under a clear
-- consent line is the yes (Spam Act 2003: express consent); there is no
-- "confirm your email" step. Mobile is optional.
-- Rules:
--   * RLS on, in this migration. Artists read and remove their own fans only.
--   * Nobody writes this table directly. Sign-ups go through fan_join(), which
--     only the server (service role) can run. The artist comes from the
--     published funnel, never from the browser, and the consent wording saved
--     is the line the fan saw under the button.
--   * Every fan has an unsubscribe token, and unsubscribes are respected:
--     joining again is a fresh yes and clears it.
-- Matches Artist OS fan_contacts (0005/0017/0018) plus the funnel columns,
-- so it can move over on merge. confirmed_at stays for that table's shape.

create table public.fan_contacts (
  id uuid primary key default gen_random_uuid(),
  artist_id uuid not null references auth.users (id) on delete cascade,
  email text not null check (email = lower(email) and email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' and char_length(email) <= 254),
  name text check (char_length(name) <= 80),
  phone text check (phone ~ '^\+?[0-9]{8,15}$'),
  city text check (char_length(city) <= 80),
  opted_in_at timestamptz not null default now(),
  confirmed_at timestamptz,
  unsubscribed_at timestamptz,
  unsubscribe_token uuid not null unique default gen_random_uuid(),
  source text not null default 'funnel',
  funnel_id uuid references public.funnels (id) on delete set null,
  step_id uuid,
  consent_text text not null,
  ip_hash text,
  last_joined_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  unique (artist_id, email)
);
create index fan_contacts_artist_idx on public.fan_contacts (artist_id, created_at desc);
create index fan_contacts_ip_idx on public.fan_contacts (ip_hash, last_joined_at);
alter table public.fan_contacts enable row level security;
create policy fans_own_select on public.fan_contacts for select to authenticated using (artist_id = auth.uid());
create policy fans_own_delete on public.fan_contacts for delete to authenticated using (artist_id = auth.uid());
-- No insert or update policies: fan_join() and fan_unsubscribe() only.

-- fan_join: save a fan from a published funnel's form.
-- Returns the fan's token (so "Wrong email? Change it" can replace this entry)
-- and the form's gift link, if it has one.
create function public.fan_join(
  p_funnel_id uuid,
  p_step_id uuid,
  p_form_id text,
  p_email text,
  p_name text,
  p_phone text,
  p_city text,
  p_consent text,
  p_ip_hash text,
  p_replaces uuid
) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_artist uuid;
  v_form jsonb;
  v_email text := lower(btrim(p_email));
  v_token uuid;
begin
  select f.artist_id, (
           select b from jsonb_path_query(f.published, 'strict $.steps[*] ? (@.id == $s).blocks.**', jsonb_build_object('s', p_step_id::text)) b
            where jsonb_typeof(b) = 'object' and b->>'type' = 'form' and b->>'id' = p_form_id
            limit 1)
    into v_artist, v_form
    from public.funnels f
   where f.id = p_funnel_id and f.status = 'published' and f.published is not null;
  if v_artist is null or v_form is null then
    raise exception 'form not found' using errcode = 'P0002';
  end if;

  -- A few sign-ups from one connection is normal (a household); a flood isn't.
  if p_ip_hash is not null and (
    select count(*) from public.fan_contacts c where c.ip_hash = p_ip_hash and c.last_joined_at > now() - interval '1 hour'
  ) >= 20 then
    raise exception 'too many sign-ups' using errcode = 'P0001';
  end if;

  -- "Wrong email? Change it": drop the entry they just made, if it's fresh.
  if p_replaces is not null then
    delete from public.fan_contacts c
     where c.unsubscribe_token = p_replaces and c.artist_id = v_artist
       and c.funnel_id = p_funnel_id and c.created_at > now() - interval '1 hour' and c.email <> v_email;
  end if;

  insert into public.fan_contacts as c (artist_id, email, name, phone, city, consent_text, funnel_id, step_id, ip_hash)
  values (v_artist, v_email, nullif(btrim(p_name), ''), nullif(p_phone, ''), nullif(btrim(p_city), ''), p_consent, p_funnel_id, p_step_id, p_ip_hash)
  on conflict (artist_id, email) do update set
    name = coalesce(excluded.name, c.name),
    phone = coalesce(excluded.phone, c.phone),
    city = coalesce(excluded.city, c.city),
    consent_text = excluded.consent_text,
    opted_in_at = case when c.unsubscribed_at is not null then now() else c.opted_in_at end,
    unsubscribed_at = null,
    funnel_id = excluded.funnel_id,
    step_id = excluded.step_id,
    ip_hash = excluded.ip_hash,
    last_joined_at = now()
  returning c.unsubscribe_token into v_token;

  return jsonb_build_object('token', v_token, 'gift', nullif(v_form->'props'->>'gift', ''));
end $$;
revoke execute on function public.fan_join(uuid, uuid, text, text, text, text, text, text, text, uuid) from public, anon, authenticated;
grant execute on function public.fan_join(uuid, uuid, text, text, text, text, text, text, text, uuid) to service_role;

-- fan_unsubscribe: from the link in every email. p_confirm false only looks
-- the token up (the page asks first, so link scanners can't unsubscribe anyone).
create function public.fan_unsubscribe(p_token uuid, p_confirm boolean) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v public.fan_contacts;
begin
  if p_confirm then
    update public.fan_contacts c set unsubscribed_at = coalesce(c.unsubscribed_at, now())
     where c.unsubscribe_token = p_token returning * into v;
  else
    select * into v from public.fan_contacts c where c.unsubscribe_token = p_token;
  end if;
  if v.id is null then return null; end if;
  return jsonb_build_object(
    'email', v.email,
    'unsubscribed', v.unsubscribed_at is not null,
    'artist', (select p.display_name from public.profiles p where p.user_id = v.artist_id)
  );
end $$;
revoke execute on function public.fan_unsubscribe(uuid, boolean) from public, anon, authenticated;
grant execute on function public.fan_unsubscribe(uuid, boolean) to service_role;
