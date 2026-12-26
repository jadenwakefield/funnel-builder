-- 0017: phone alerts (docs/ALERTS.md). A Telegram message to the artist each
-- time a new fan joins.
-- Adds two tables, one trigger and a few functions. Safe to run before the new
-- code goes online: nothing is queued until an artist has connected a phone.
-- Rules:
--   * RLS on. Artists can see that their phone is connected and under what
--     name. Only the server writes, and only it sees chat ids and codes.
--   * A phone is connected by a one-time code that lasts 15 minutes. Only its
--     hash is kept.
--   * An alert can never stop a fan from joining.
--   * New fans only: not an uploaded list, and not a fan who joins again.
--   * Removing a fan removes their waiting alert.

create table public.phone_alerts (
  artist_id uuid primary key references auth.users (id) on delete cascade,
  chat_id bigint, -- null: not connected
  chat_name text check (char_length(chat_name) <= 80),
  connected_at timestamptz,
  code_hash text unique,
  code_until timestamptz,
  last_alert_at timestamptz
);
create index phone_alerts_chat_idx on public.phone_alerts (chat_id);
alter table public.phone_alerts enable row level security;
create policy phone_alerts_own_select on public.phone_alerts for select to authenticated using (artist_id = (select auth.uid()));
revoke all on public.phone_alerts from anon, authenticated;
grant select (artist_id, chat_name, connected_at) on public.phone_alerts to authenticated;

-- Alerts still to send. A row is deleted once its message has gone.
create table public.fan_alerts (
  fan_id uuid primary key references public.fan_contacts (id) on delete cascade,
  artist_id uuid not null references auth.users (id) on delete cascade,
  wait_until timestamptz not null default now(),
  created_at timestamptz not null default now()
);
create index fan_alerts_artist_idx on public.fan_alerts (artist_id, wait_until);
alter table public.fan_alerts enable row level security;
revoke all on public.fan_alerts from anon, authenticated;

create function public.fan_alert_queue() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.fan_alerts (fan_id, artist_id)
  select new.id, new.artist_id from public.phone_alerts p where p.artist_id = new.artist_id and p.chat_id is not null;
  return null;
exception when others then
  raise warning 'fan alert not queued: %', sqlstate;
  return null;
end $$;
revoke execute on function public.fan_alert_queue() from public, anon, authenticated;
create trigger fan_alert_queue after insert on public.fan_contacts
  for each row when (new.source <> 'import') execute function public.fan_alert_queue();

-- A new one-time code. A phone that's already connected stays so until it's used.
create function public.phone_alert_code(p_artist uuid, p_hash text) returns void
language sql security definer set search_path = '' as $$
  insert into public.phone_alerts (artist_id, code_hash, code_until) values (p_artist, p_hash, now() + interval '15 minutes')
  on conflict (artist_id) do update set code_hash = excluded.code_hash, code_until = excluded.code_until;
$$;

-- The artist pressed Start in Telegram. False when the code is wrong, used or old.
create function public.phone_alert_connect(p_hash text, p_chat bigint, p_name text) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  update public.phone_alerts p
     set chat_id = p_chat, chat_name = nullif(left(btrim(p_name), 80), ''), connected_at = now(), code_hash = null, code_until = null, last_alert_at = null
   where p.code_hash = p_hash and p.code_until > now();
  return found;
end $$;

-- Disconnect, by artist (the Connections page) or by chat (/stop, or the bot
-- was blocked). Alerts still waiting are dropped.
create function public.phone_alert_off(p_artist uuid, p_chat bigint) returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  v_ids uuid[];
begin
  with off as (
    update public.phone_alerts p
       set chat_id = null, chat_name = null, connected_at = null, code_hash = null, code_until = null
     where p.artist_id = p_artist or p.chat_id = p_chat
    returning p.artist_id)
  select array_agg(artist_id) into v_ids from off;
  delete from public.fan_alerts a where a.artist_id = any (v_ids);
  return v_ids is not null;
end $$;

-- The next message to send: everything waiting for one artist, so a rush of
-- fans is one message and not fifty. Null: nothing to send. {"wait": true}:
-- something is waiting, but that phone had a message in the last 5 seconds.
-- What's handed out is held for 5 minutes. If it isn't marked done by then, it
-- goes out again.
create function public.fan_alerts_claim() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v public.phone_alerts;
  v_ids uuid[];
begin
  delete from public.fan_alerts a where a.created_at < now() - interval '1 day'; -- old news

  select p.* into v from public.phone_alerts p
   where p.chat_id is not null
     and (p.last_alert_at is null or p.last_alert_at < now() - interval '5 seconds')
     and exists (select 1 from public.fan_alerts a where a.artist_id = p.artist_id and a.wait_until <= now())
   order by p.last_alert_at nulls first
   limit 1
   for update of p skip locked;
  if v.artist_id is null then
    if exists (
      select 1 from public.fan_alerts a join public.phone_alerts p on p.artist_id = a.artist_id
       where a.wait_until <= now() and p.chat_id is not null
    ) then return '{"wait": true}'::jsonb; end if;
    return null;
  end if;

  update public.phone_alerts p set last_alert_at = now() where p.artist_id = v.artist_id;
  with held as (
    update public.fan_alerts a set wait_until = now() + interval '5 minutes'
     where a.artist_id = v.artist_id and a.wait_until <= now()
    returning a.fan_id)
  select array_agg(fan_id) into v_ids from held;
  if v_ids is null then return '{"wait": true}'::jsonb; end if;

  return jsonb_build_object(
    'chat', v.chat_id,
    'ids', to_jsonb(v_ids),
    'total', (select count(*) from public.fan_contacts c where c.artist_id = v.artist_id and c.unsubscribed_at is null),
    'fans', (
      select jsonb_agg(jsonb_build_object('email', x.email, 'name', x.name, 'city', x.city, 'from', x.place) order by x.created_at)
        from (
          select c.email, c.name, c.city, c.created_at, coalesce(f.name, u.song_title) as place
            from public.fan_contacts c
            left join public.funnels f on f.id = c.funnel_id
            left join public.unlock_funnels u on u.id = c.unlock_funnel_id
           where c.id = any (v_ids)
           order by c.created_at
           limit 10) x));
end $$;

create function public.fan_alerts_done(p_fans uuid[]) returns void
language sql security definer set search_path = '' as $$
  delete from public.fan_alerts a where a.fan_id = any (p_fans);
$$;

revoke execute on function public.phone_alert_code(uuid, text) from public, anon, authenticated;
revoke execute on function public.phone_alert_connect(text, bigint, text) from public, anon, authenticated;
revoke execute on function public.phone_alert_off(uuid, bigint) from public, anon, authenticated;
revoke execute on function public.fan_alerts_claim() from public, anon, authenticated;
revoke execute on function public.fan_alerts_done(uuid[]) from public, anon, authenticated;
grant execute on function public.phone_alert_code(uuid, text) to service_role;
grant execute on function public.phone_alert_connect(text, bigint, text) to service_role;
grant execute on function public.phone_alert_off(uuid, bigint) to service_role;
grant execute on function public.fan_alerts_claim() to service_role;
grant execute on function public.fan_alerts_done(uuid[]) to service_role;
