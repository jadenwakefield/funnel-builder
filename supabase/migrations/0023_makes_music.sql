-- "I make music too": a tick box a form can show. Fans who tick it are marked on
-- the Fans list, counted per funnel, named in the phone alert, and can go to the
-- artist's Notion (docs/MAKES-MUSIC.md).
--
-- Adds columns and one function, and replaces fan_alerts_claim() with one that
-- says more. The code online today keeps working with all of it.
-- Rules:
--   * Ticking marks them for good. Leaving it empty on a later form isn't a no.
--   * An existing fan who ticks it for the first time sets off an alert too.

alter table public.fan_contacts
  add column makes_music_at timestamptz,
  add column music_from text check (length(music_from) <= 120), -- where that visit came from: "instagram", "dm / launch"
  add column notion_at timestamptz,   -- when they were put in Notion
  add column notion_wait timestamptz; -- being sent now, or not to be tried again before this
create index fan_contacts_notion_idx on public.fan_contacts (artist_id, makes_music_at) where makes_music_at is not null and notion_at is null;

alter table public.funnel_joins add column makes_music boolean not null default false;

-- An alert about somebody who was on the list already.
alter table public.fan_alerts add column known boolean not null default false;

-- Called by the server straight after fan_join(), with the token it gave back.
create function public.fan_makes_music(p_token uuid, p_funnel_id uuid, p_from text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v public.fan_contacts;
begin
  select c.* into v from public.fan_contacts c where c.unsubscribe_token = p_token for update;
  if v.id is null then return; end if;

  update public.funnel_joins j set makes_music = true where j.fan_id = v.id and j.funnel_id = p_funnel_id;
  if v.makes_music_at is not null then return; end if;

  update public.fan_contacts c set makes_music_at = now(), music_from = nullif(left(btrim(p_from), 120), '') where c.id = v.id;
  -- A new fan's alert is waiting already, and will say it. Anyone else needs one.
  insert into public.fan_alerts (fan_id, artist_id, known)
  select v.id, v.artist_id, true from public.phone_alerts p where p.artist_id = v.artist_id and p.chat_id is not null
  on conflict (fan_id) do nothing;
end $$;
revoke execute on function public.fan_makes_music(uuid, uuid, text) from public, anon, authenticated;
grant execute on function public.fan_makes_music(uuid, uuid, text) to service_role;

-- As in 0017, and each fan also says "music" and "known".
create or replace function public.fan_alerts_claim() returns jsonb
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
      select jsonb_agg(jsonb_build_object('email', x.email, 'name', x.name, 'city', x.city, 'from', x.place, 'music', x.music, 'known', x.known) order by x.created_at)
        from (
          select c.email, c.name, c.city, c.created_at, coalesce(f.name, u.song_title) as place, c.makes_music_at is not null as music, a.known
            from public.fan_contacts c
            join public.fan_alerts a on a.fan_id = c.id
            left join public.funnels f on f.id = c.funnel_id
            left join public.unlock_funnels u on u.id = c.unlock_funnel_id
           where c.id = any (v_ids)
           order by c.created_at
           limit 10) x));
end $$;
