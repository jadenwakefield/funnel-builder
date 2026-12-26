-- 0015: email sequences (docs/EMAIL.md). Each funnel can have a run of emails that
-- a fan gets one after the other, starting the moment they join.
-- Adds tables and functions, and changes nothing that's live: until an artist
-- turns a sequence on, every fan gets the same welcome email as before. Safe to
-- run before the new code goes online.
-- Rules:
--   * RLS on. Artists read their own rows. Every write goes through the
--     functions below, which check the funnel is theirs.
--   * Artists edit a draft (email_sequences.draft). Fans only ever get the live
--     emails (email_sequence_steps), which change when the artist says so.
--   * A fan gets the next email in the list that they haven't had. Never the
--     same one twice: `had` remembers, and unique (step_id, fan_id) makes sure.
--   * The first email only goes to someone the moment they join.
--   * Waits are counted from the fan's last email, and stand still during a
--     pause, so a restart carries on and never sends a pile of late emails.

create table public.email_sequences (
  funnel_id uuid primary key references public.funnels (id) on delete cascade,
  artist_id uuid not null references auth.users (id) on delete cascade,
  status text not null default 'off' check (status in ('off', 'on', 'paused')),
  draft jsonb not null default '[]'::jsonb check (jsonb_typeof(draft) = 'array'),
  version integer not null default 0, -- goes up with each save, so two open tabs can't undo each other
  paused_at timestamptz,
  updated_at timestamptz not null default now()
);
create index email_sequences_artist_idx on public.email_sequences (artist_id);
alter table public.email_sequences enable row level security;
create policy email_sequences_own_select on public.email_sequences for select to authenticated using (artist_id = (select auth.uid()));
revoke all on public.email_sequences from anon, authenticated;
grant select on public.email_sequences to authenticated;

-- The live emails, in order. A deleted one keeps its row (removed_at), so what
-- fans already got still counts.
create table public.email_sequence_steps (
  id uuid primary key,
  funnel_id uuid not null references public.email_sequences (funnel_id) on delete cascade,
  artist_id uuid not null references auth.users (id) on delete cascade,
  position integer not null check (position >= 0),
  wait_days integer not null check (wait_days between 0 and 365), -- after the fan's last email
  subject text not null check (btrim(subject) <> '' and char_length(subject) <= 150),
  body text not null check (btrim(body) <> '' and char_length(body) <= 20000),
  button_label text not null default '' check (char_length(button_label) <= 40),
  button_url text not null default '' check (button_url = '' or (button_url ~* '^https?://' and char_length(button_url) <= 2000)),
  song_title text not null default '' check (char_length(song_title) <= 120),
  song_cover text not null default '' check (song_cover = '' or (song_cover ~* '^https?://' and char_length(song_cover) <= 2000)),
  song_url text not null default '' check (song_url = '' or (song_url ~* '^https?://' and char_length(song_url) <= 2000)),
  removed_at timestamptz,
  created_at timestamptz not null default now()
);
create index email_sequence_steps_funnel_idx on public.email_sequence_steps (funnel_id, position) where removed_at is null;
create index email_sequence_steps_artist_idx on public.email_sequence_steps (artist_id);
alter table public.email_sequence_steps enable row level security;
create policy email_sequence_steps_own_select on public.email_sequence_steps for select to authenticated using (artist_id = (select auth.uid()));
revoke all on public.email_sequence_steps from anon, authenticated;
grant select on public.email_sequence_steps to authenticated;

-- Where each fan is up to. One row per fan per funnel, for good: that's what
-- stops joining again from starting it again.
create table public.email_sequence_fans (
  funnel_id uuid not null references public.email_sequences (funnel_id) on delete cascade,
  fan_id uuid not null references public.fan_contacts (id) on delete cascade,
  artist_id uuid not null references auth.users (id) on delete cascade,
  had uuid[] not null default '{}',   -- emails they've had, or started after
  fresh boolean not null default true, -- nothing sent since they started, so no wait
  since timestamptz not null default now(), -- the wait is counted from here
  next_step uuid references public.email_sequence_steps (id) on delete set null,
  next_at timestamptz,
  gift_url text check (char_length(gift_url) <= 2000), -- the download from the form they used
  finished_at timestamptz,
  left_at timestamptz, -- unsubscribed, a dead address, or a spam report
  created_at timestamptz not null default now(),
  primary key (funnel_id, fan_id)
);
create index email_sequence_fans_due_idx on public.email_sequence_fans (next_at) where next_at is not null;
create index email_sequence_fans_fan_idx on public.email_sequence_fans (fan_id);
create index email_sequence_fans_artist_idx on public.email_sequence_fans (artist_id);
create index email_sequence_fans_step_idx on public.email_sequence_fans (next_step);
alter table public.email_sequence_fans enable row level security;
create policy email_sequence_fans_own_select on public.email_sequence_fans for select to authenticated using (artist_id = (select auth.uid()));
revoke all on public.email_sequence_fans from anon, authenticated;
grant select on public.email_sequence_fans to authenticated;

-- The queue learns about sequences. The first email of a sequence is a
-- 'welcome' (the fan is waiting for it); the rest are 'sequence'. step_id goes
-- empty if the funnel is deleted, and the record of what was sent stays.
alter table public.email_messages
  add column step_id uuid references public.email_sequence_steps (id) on delete set null,
  add column song_title text check (char_length(song_title) <= 120),
  add column song_cover text check (char_length(song_cover) <= 2000),
  add column song_url text check (char_length(song_url) <= 2000),
  add column gift_url text check (char_length(gift_url) <= 2000);
alter table public.email_messages drop constraint email_messages_kind_check;
alter table public.email_messages add constraint email_messages_kind_check check (kind in ('welcome', 'broadcast', 'sequence'));
alter table public.email_messages add constraint email_messages_step_check check (step_id is null or kind in ('welcome', 'sequence'));
alter table public.email_messages add constraint email_messages_step_id_fan_id_key unique (step_id, fan_id);

-- ---------- working out what's next (used by the functions below only) -----------

-- The next email for a fan who has had these ones.
create function public.email_sequence_next(p_funnel uuid, p_had uuid[]) returns table (step_id uuid, wait_days integer)
language sql stable set search_path = '' as $$
  select s.id, s.wait_days from public.email_sequence_steps s
   where s.funnel_id = p_funnel and s.removed_at is null and s.id <> all (p_had)
     and (s.position > 0 or p_had = '{}')
   order by s.position limit 1
$$;
revoke execute on function public.email_sequence_next(uuid, uuid[]) from public, anon, authenticated;

-- Works out what's next again for everyone part-way through (or one fan), after
-- the emails, their order or their waits change. Someone who has had them all is
-- finished, and stays finished if more are added later.
create function public.email_sequence_plan(p_funnel uuid, p_fan uuid) returns void
language sql security definer set search_path = '' as $$
  update public.email_sequence_fans f
     set next_step = n.step_id,
         next_at = case when n.step_id is null then null when f.fresh then f.since else f.since + make_interval(days => n.wait_days) end,
         finished_at = case when n.step_id is null then now() end
    from public.email_sequence_fans o
    left join lateral public.email_sequence_next(o.funnel_id, o.had) n on true
   where o.funnel_id = p_funnel and (p_fan is null or o.fan_id = p_fan)
     and o.finished_at is null and o.left_at is null
     and f.funnel_id = o.funnel_id and f.fan_id = o.fan_id
$$;
revoke execute on function public.email_sequence_plan(uuid, uuid) from public, anon, authenticated;

-- ---------- the artist's buttons --------------------------------------------------

-- Saves the draft and returns its new version. Fans see nothing yet.
create function public.email_sequence_save(p_funnel_id uuid, p_emails jsonb, p_version integer) returns integer
language plpgsql security definer set search_path = '' as $$
declare
  v_version integer;
begin
  if auth.uid() is null then raise exception 'signed out' using errcode = '42501'; end if;
  if not exists (select 1 from public.funnels f where f.id = p_funnel_id and f.artist_id = auth.uid()) then
    raise exception 'funnel not found' using errcode = 'P0002';
  end if;
  if jsonb_typeof(p_emails) is distinct from 'array' or octet_length(p_emails::text) > 2000000 then
    raise exception 'too big' using errcode = 'P0001';
  end if;
  insert into public.email_sequences (funnel_id, artist_id) values (p_funnel_id, auth.uid()) on conflict do nothing;
  update public.email_sequences q set draft = p_emails, version = q.version + 1, updated_at = now()
   where q.funnel_id = p_funnel_id and q.version = p_version
  returning q.version into v_version;
  if v_version is null then raise exception 'changed elsewhere' using errcode = 'P0001'; end if;
  return v_version;
end $$;
revoke execute on function public.email_sequence_save(uuid, jsonb, integer) from public, anon;
grant execute on function public.email_sequence_save(uuid, jsonb, integer) to authenticated;

-- Puts the draft live and turns the sequence on. Also how a paused one starts
-- again, and how changes to one that's on reach fans. p_version: the draft the
-- artist was looking at.
create function public.email_sequence_on(p_funnel_id uuid, p_version integer) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v public.email_sequences;
  v_acc public.email_accounts;
  v_ids uuid[];
begin
  select * into v from public.email_sequences q where q.funnel_id = p_funnel_id and q.artist_id = auth.uid() for update;
  if v.funnel_id is null then raise exception 'sequence not found' using errcode = 'P0002'; end if;
  if v.version <> p_version then raise exception 'changed elsewhere' using errcode = 'P0001'; end if;
  if jsonb_array_length(v.draft) = 0 then raise exception 'no emails' using errcode = 'P0001'; end if;
  select * into v_acc from public.email_accounts a where a.artist_id = v.artist_id;
  if v_acc.artist_id is null then raise exception 'no sender' using errcode = 'P0001'; end if;
  if v_acc.paused_at is not null then raise exception 'sending paused' using errcode = 'P0001'; end if;

  select array_agg((x->>'id')::uuid) into v_ids from jsonb_array_elements(v.draft) x;
  if (select count(distinct i) from unnest(v_ids) i) <> jsonb_array_length(v.draft) then raise exception 'same email twice' using errcode = 'P0001'; end if;
  if exists (select 1 from public.email_sequence_steps s where s.id = any (v_ids) and s.funnel_id <> p_funnel_id) then
    raise exception 'email belongs to another funnel' using errcode = '42501';
  end if;

  update public.email_sequence_steps s set removed_at = now()
   where s.funnel_id = p_funnel_id and s.removed_at is null and s.id <> all (v_ids);
  insert into public.email_sequence_steps as s (id, funnel_id, artist_id, position, wait_days, subject, body, button_label, button_url, song_title, song_cover, song_url)
  select (x->>'id')::uuid, p_funnel_id, v.artist_id, (i - 1)::integer,
         case when i = 1 then 0 else greatest(coalesce((x->>'wait')::integer, 1), 1) end,
         x->>'subject', x->>'body', coalesce(x->>'button_label', ''), coalesce(x->>'button_url', ''),
         coalesce(x->>'song_title', ''), coalesce(x->>'song_cover', ''), coalesce(x->>'song_url', '')
    from jsonb_array_elements(v.draft) with ordinality as e(x, i)
  on conflict (id) do update set
    position = excluded.position, wait_days = excluded.wait_days, subject = excluded.subject, body = excluded.body,
    button_label = excluded.button_label, button_url = excluded.button_url,
    song_title = excluded.song_title, song_cover = excluded.song_cover, song_url = excluded.song_url, removed_at = null;

  -- After a pause, everyone carries on with as long left to wait as they had.
  if v.status = 'paused' then
    update public.email_sequence_fans f set since = f.since + greatest(now() - greatest(v.paused_at, f.since), interval '0')
     where f.funnel_id = p_funnel_id and f.finished_at is null and f.left_at is null;
  end if;
  update public.email_sequences set status = 'on', paused_at = null, updated_at = now() where funnel_id = p_funnel_id;
  perform public.email_sequence_plan(p_funnel_id, null);
end $$;
revoke execute on function public.email_sequence_on(uuid, integer) from public, anon;
grant execute on function public.email_sequence_on(uuid, integer) to authenticated;

create function public.email_sequence_pause(p_funnel_id uuid) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  -- If all the artist's emails were paused first, the clock stopped back then.
  update public.email_sequences q
     set status = 'paused', updated_at = now(),
         paused_at = coalesce((select a.paused_at from public.email_accounts a where a.artist_id = q.artist_id), now())
   where q.funnel_id = p_funnel_id and q.artist_id = auth.uid() and q.status = 'on';
  return found;
end $$;
revoke execute on function public.email_sequence_pause(uuid) from public, anon;
grant execute on function public.email_sequence_pause(uuid) to authenticated;

-- How many fans could be added, for each email they could start at: people the
-- artist can email who aren't part-way through and haven't had that email.
-- `here` = the ones whose last sign-up was on this funnel.
create function public.email_sequence_can_add(p_funnel_id uuid) returns table (step_id uuid, everyone bigint, here bigint)
language sql stable security invoker set search_path = '' as $$
  select s.id, count(c.id), count(c.id) filter (where c.funnel_id = p_funnel_id)
    from public.email_sequence_steps s
    left join (
      select c.id, c.funnel_id, f.had
        from public.fan_contacts c
        left join public.email_sequence_fans f on f.fan_id = c.id and f.funnel_id = p_funnel_id
       where c.artist_id = (select auth.uid()) and c.unsubscribed_at is null and c.email_status = 'ok'
         and (f.fan_id is null or f.finished_at is not null or f.left_at is not null)
    ) c on c.had is null or s.id <> all (c.had)
   where s.funnel_id = p_funnel_id and s.removed_at is null
   group by s.id
$$;
revoke execute on function public.email_sequence_can_add(uuid) from public, anon;
grant execute on function public.email_sequence_can_add(uuid) to authenticated;

-- Adds those fans, starting at one email. A long list starts in the same growing
-- steps as an email to everyone (100, up to 500, up to 1,500, then 1,500 at a
-- time, 4 minutes apart), so a bad list shows up early. Returns how many.
create function public.email_sequence_add(p_funnel_id uuid, p_step uuid, p_here boolean, p_gift text) returns integer
language plpgsql security definer set search_path = '' as $$
declare
  v public.email_sequences;
  v_position integer;
  v_before uuid[];
  v_total integer;
begin
  select * into v from public.email_sequences q where q.funnel_id = p_funnel_id and q.artist_id = auth.uid() for update;
  if v.funnel_id is null then raise exception 'sequence not found' using errcode = 'P0002'; end if;
  if v.status <> 'on' then raise exception 'not on' using errcode = 'P0001'; end if;
  if not exists (select 1 from public.email_accounts a where a.artist_id = v.artist_id and a.paused_at is null) then
    raise exception 'sending paused' using errcode = 'P0001';
  end if;
  select s.position into v_position from public.email_sequence_steps s where s.id = p_step and s.funnel_id = p_funnel_id and s.removed_at is null;
  if v_position is null then raise exception 'email not found' using errcode = 'P0002'; end if;
  select coalesce(array_agg(s.id), '{}') into v_before from public.email_sequence_steps s
   where s.funnel_id = p_funnel_id and s.removed_at is null and s.position < v_position;

  insert into public.email_sequence_fans as f (funnel_id, fan_id, artist_id, had, since, next_step, next_at, gift_url)
  select p_funnel_id, w.id, v.artist_id, v_before, w.start, p_step, w.start, case when p_gift ~* '^https?://' then left(p_gift, 2000) end
    from (
      select r.id, now() + make_interval(mins => (case when r.n <= 100 then 0 when r.n <= 500 then 4 when r.n <= 1500 then 8 else 4 * ((r.n - 1) / 1500 + 2) end)::integer) as start
        from (
          select c.id, row_number() over (order by c.opted_in_at desc, c.id) as n
            from public.fan_contacts c
            left join public.email_sequence_fans x on x.fan_id = c.id and x.funnel_id = p_funnel_id
           where c.artist_id = v.artist_id and c.unsubscribed_at is null and c.email_status = 'ok'
             and (not p_here or c.funnel_id = p_funnel_id)
             and (x.fan_id is null or ((x.finished_at is not null or x.left_at is not null) and p_step <> all (x.had)))
        ) r
    ) w
  on conflict (funnel_id, fan_id) do update set
    had = f.had || excluded.had, fresh = true, since = excluded.since, next_step = excluded.next_step, next_at = excluded.next_at,
    finished_at = null, left_at = null;
  get diagnostics v_total = row_count;
  return v_total;
end $$;
revoke execute on function public.email_sequence_add(uuid, uuid, boolean, text) from public, anon;
grant execute on function public.email_sequence_add(uuid, uuid, boolean, text) to authenticated;

-- The numbers for one funnel's sequence (RLS: the artist's own).
create function public.email_sequence_stats(p_funnel_id uuid) returns jsonb
language sql stable security invoker set search_path = '' as $$
  select jsonb_build_object(
    'part_way', (select count(*) from public.email_sequence_fans f where f.funnel_id = p_funnel_id and f.finished_at is null and f.left_at is null),
    'finished', (select count(*) from public.email_sequence_fans f where f.funnel_id = p_funnel_id and f.finished_at is not null),
    'left', (select count(*) from public.email_sequence_fans f where f.funnel_id = p_funnel_id and f.left_at is not null),
    'steps', coalesce((
      select jsonb_object_agg(t.step_id, jsonb_build_object('sent', t.sent, 'delivered', t.delivered, 'left', t.gone))
        from (
          select m.step_id,
                 count(*) filter (where m.status in ('sent', 'delivered', 'bounced', 'complained')) as sent,
                 count(*) filter (where m.status in ('delivered', 'complained')) as delivered,
                 count(*) filter (where m.unsubscribed_at is not null or m.status = 'complained') as gone
            from public.email_messages m
            join public.email_sequence_steps s on s.id = m.step_id
           where s.funnel_id = p_funnel_id
           group by m.step_id) t), '{}'::jsonb))
$$;
revoke execute on function public.email_sequence_stats(uuid) from public, anon;
grant execute on function public.email_sequence_stats(uuid) to authenticated;

-- ---------- fans going through it (server only) --------------------------------------

-- Queues every email that's due (or one fan's). Runs before each send and on the
-- timer. A fan with one still waiting to go isn't given another. Returns how many.
create function public.email_sequence_due(p_fan uuid default null) returns integer
language plpgsql security definer set search_path = '' as $$
declare
  v_count integer;
begin
  with due as (
    select f.funnel_id, f.fan_id, f.artist_id, f.next_step, f.gift_url, f.had || f.next_step as had
      from public.email_sequence_fans f
      join public.email_sequences q on q.funnel_id = f.funnel_id and q.status = 'on'
      join public.email_accounts a on a.artist_id = f.artist_id and a.paused_at is null
     where f.next_at <= now() and f.next_step is not null and (p_fan is null or f.fan_id = p_fan)
       and not exists (select 1 from public.email_messages m where m.fan_id = f.fan_id and m.step_id is not null and m.status in ('queued', 'sending'))
     order by f.next_at limit 1000
     for update of f skip locked for share of q skip locked
  ),
  queued as (
    insert into public.email_messages (artist_id, fan_id, step_id, kind, subject, body, button_label, button_url, song_title, song_cover, song_url, gift_url)
    select d.artist_id, d.fan_id, s.id, case when s.position = 0 then 'welcome' else 'sequence' end,
           s.subject, s.body, nullif(s.button_label, ''), nullif(s.button_url, ''), nullif(s.song_title, ''), nullif(s.song_cover, ''), nullif(s.song_url, ''),
           case when s.position = 0 then d.gift_url end
      from due d join public.email_sequence_steps s on s.id = d.next_step
    on conflict (step_id, fan_id) do nothing
  )
  update public.email_sequence_fans f
     set had = d.had, fresh = false, since = now(),
         next_step = n.step_id, next_at = now() + make_interval(days => n.wait_days),
         finished_at = case when n.step_id is null then now() end
    from due d left join lateral public.email_sequence_next(d.funnel_id, d.had) n on true
   where f.funnel_id = d.funnel_id and f.fan_id = d.fan_id;
  get diagnostics v_count = row_count;
  return v_count;
end $$;
revoke execute on function public.email_sequence_due(uuid) from public, anon, authenticated;
grant execute on function public.email_sequence_due(uuid) to service_role;

-- A fan just joined from this funnel's form.
--   'off'      no sequence here: send the usual welcome email
--   'started'  they're in, and the first email is queued
--   'again'    they've been in it before: nothing starts again. Someone who had
--              left carries on from where they stopped.
--   'limit'    this address has had too many welcomes today (as in email_welcome)
create function public.email_sequence_join(p_funnel_id uuid, p_token uuid, p_gift text) returns text
language plpgsql security definer set search_path = '' as $$
declare
  v_artist uuid;
  v_fan public.fan_contacts;
begin
  select q.artist_id into v_artist from public.email_sequences q where q.funnel_id = p_funnel_id and q.status = 'on' for share;
  if v_artist is null then return 'off'; end if;
  select * into v_fan from public.fan_contacts c where c.unsubscribe_token = p_token and c.artist_id = v_artist for update;
  if v_fan.id is null or v_fan.unsubscribed_at is not null or v_fan.email_status <> 'ok' then return 'off'; end if;

  if exists (select 1 from public.email_sequence_fans f where f.funnel_id = p_funnel_id and f.fan_id = v_fan.id) then
    update public.email_sequence_fans f set left_at = null, since = now()
     where f.funnel_id = p_funnel_id and f.fan_id = v_fan.id and f.left_at is not null;
    if found then
      perform public.email_sequence_plan(p_funnel_id, v_fan.id);
      perform public.email_sequence_due(v_fan.id);
    end if;
    return 'again';
  end if;

  if (
    select count(*) from public.email_messages m
      join public.fan_contacts c on c.id = m.fan_id
     where c.email = v_fan.email and m.kind = 'welcome' and m.created_at > now() - interval '1 day'
  ) >= 5 then return 'limit'; end if;

  insert into public.email_sequence_fans (funnel_id, fan_id, artist_id, gift_url)
  values (p_funnel_id, v_fan.id, v_artist, case when p_gift ~* '^https?://' then left(p_gift, 2000) end);
  perform public.email_sequence_plan(p_funnel_id, v_fan.id);
  perform public.email_sequence_due(v_fan.id);
  return 'started';
end $$;
revoke execute on function public.email_sequence_join(uuid, uuid, text) from public, anon, authenticated;
grant execute on function public.email_sequence_join(uuid, uuid, text) to service_role;

-- A fan who unsubscribes, bounces or reports spam stops there, in every sequence.
create function public.email_sequence_fan_left() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  update public.email_sequence_fans f set left_at = now(), next_step = null, next_at = null
   where f.fan_id = new.id and f.finished_at is null and f.left_at is null;
  return null;
end $$;
revoke execute on function public.email_sequence_fan_left() from public, anon, authenticated;
create trigger email_sequence_fan_left after update of unsubscribed_at, email_status on public.fan_contacts
  for each row when (old.unsubscribed_at is null and old.email_status = 'ok' and (new.unsubscribed_at is not null or new.email_status <> 'ok'))
  execute function public.email_sequence_fan_left();

-- All of an artist's emails were paused, and now they're not: their sequences
-- carry on with as long left to wait as they had. (One the artist paused
-- themselves is caught up when they turn it back on.)
create function public.email_sequence_restart() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  update public.email_sequence_fans f
     set since = f.since + greatest(now() - greatest(old.paused_at, f.since), interval '0'),
         next_at = f.next_at + greatest(now() - greatest(old.paused_at, f.since), interval '0')
    from public.email_sequences q
   where q.artist_id = new.artist_id and q.status = 'on' and f.funnel_id = q.funnel_id and f.next_at is not null;
  return null;
end $$;
revoke execute on function public.email_sequence_restart() from public, anon, authenticated;
create trigger email_sequence_restart after update of paused_at on public.email_accounts
  for each row when (old.paused_at is not null and new.paused_at is null)
  execute function public.email_sequence_restart();

-- ---------- the queue, now with sequences (replaces 0012's) ------------------------------

-- email_claim: as in 0012, and:
--   * a sequence's emails go with the welcome emails, first emails first;
--   * they wait while their sequence is paused;
--   * each one goes out with the words as they are now, even if it was queued
--     before an edit. One that's been deleted since isn't sent.
create or replace function public.email_claim() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_batch uuid;
  v_email public.emails;
  v_done integer;
  v_step integer;
  v_got integer := 0;
begin
  update public.email_messages set status = 'failed', error = 'gave up'
   where status = 'sending' and first_claimed_at < now() - interval '20 hours';

  select m.batch into v_batch from public.email_messages m
   where m.status = 'sending' and m.claimed_at < now() - interval '10 minutes'
   order by m.claimed_at limit 1 for update skip locked;
  if v_batch is not null then
    update public.email_messages set claimed_at = now() where batch = v_batch and status = 'sending';
    get diagnostics v_got = row_count;
  end if;

  if v_got = 0 then
    v_batch := gen_random_uuid();
    update public.email_messages m set status = 'skipped', error = 'fan left'
     where m.status = 'queued' and m.kind in ('welcome', 'sequence') and (
       (m.kind = 'welcome' and m.step_id is null and m.created_at < now() - interval '2 days')
       or not exists (select 1 from public.fan_contacts c where c.id = m.fan_id and c.unsubscribed_at is null and c.email_status = 'ok'));
    update public.email_messages m set status = 'skipped', error = 'email deleted'
     where m.status = 'queued' and m.kind in ('welcome', 'sequence') and (
       (m.kind = 'sequence' and m.step_id is null)
       or exists (select 1 from public.email_sequence_steps s where s.id = m.step_id and s.removed_at is not null));
    update public.email_messages set status = 'sending', batch = v_batch, claimed_at = now(), first_claimed_at = now()
     where id in (
       select m.id from public.email_messages m
         join public.email_accounts a on a.artist_id = m.artist_id and a.paused_at is null
        where m.status = 'queued' and m.kind in ('welcome', 'sequence')
          and (m.step_id is null or exists (
            select 1 from public.email_sequence_steps s join public.email_sequences q on q.funnel_id = s.funnel_id
             where s.id = m.step_id and q.status = 'on'))
        order by (m.kind = 'welcome') desc, m.created_at limit 100 for update of m skip locked);
    get diagnostics v_got = row_count;
    update public.email_messages m
       set subject = s.subject, body = s.body, button_label = nullif(s.button_label, ''), button_url = nullif(s.button_url, ''),
           song_title = nullif(s.song_title, ''), song_cover = nullif(s.song_cover, ''), song_url = nullif(s.song_url, '')
      from public.email_sequence_steps s
     where m.batch = v_batch and s.id = m.step_id;
  end if;

  while v_got = 0 loop
    v_email := null;
    select e.* into v_email from public.emails e
      join public.email_accounts a on a.artist_id = e.artist_id and a.paused_at is null
     where e.status = 'sending' and e.next_batch_at <= now()
     order by e.next_batch_at limit 1 for update of e skip locked;
    exit when v_email.id is null;

    update public.email_messages m set status = 'skipped', error = 'fan left'
     where m.email_id = v_email.id and m.status = 'queued'
       and not exists (select 1 from public.fan_contacts c where c.id = m.fan_id and c.unsubscribed_at is null and c.email_status = 'ok');
    select count(*) into v_done from public.email_messages m where m.email_id = v_email.id and m.status not in ('queued', 'skipped');
    v_step := case when v_done < 100 then 100 when v_done < 500 then 500 when v_done < 1500 then 1500 else (v_done / 1500 + 1) * 1500 end;

    update public.email_messages set status = 'sending', batch = v_batch, claimed_at = now(), first_claimed_at = now()
     where id in (
       select m.id from public.email_messages m where m.email_id = v_email.id and m.status = 'queued'
        order by m.id limit least(100, v_step - v_done) for update skip locked);
    get diagnostics v_got = row_count;

    if v_got = 0 then
      -- Nothing left to hand out. Done, unless a batch is still on its way.
      update public.emails e
         set status = case when s.busy then e.status else 'sent' end,
             finished_at = case when s.busy then null else now() end,
             next_batch_at = now() + interval '4 minutes'
        from (select exists (select 1 from public.email_messages m where m.email_id = v_email.id and m.status in ('queued', 'sending')) as busy) s
       where e.id = v_email.id;
    else
      update public.emails set next_batch_at = case when v_done + v_got >= v_step then now() + interval '4 minutes' else now() end where id = v_email.id;
    end if;
  end loop;

  if v_got = 0 then return null; end if;
  return jsonb_build_object('batch', v_batch, 'messages', (
    select jsonb_agg(jsonb_build_object(
             'id', m.id, 'kind', m.kind, 'to', c.email, 'name', c.name, 'token', c.unsubscribe_token,
             'from_name', a.from_name, 'reply_to', a.reply_to, 'address', a.address,
             'subject', coalesce(e.subject, m.subject), 'body', coalesce(e.body, m.body),
             'button_label', coalesce(e.button_label, m.button_label, ''), 'button_url', coalesce(e.button_url, m.button_url, ''),
             'song_title', coalesce(m.song_title, ''), 'song_cover', coalesce(m.song_cover, ''), 'song_url', coalesce(m.song_url, ''),
             'gift_url', coalesce(m.gift_url, '')
           ) order by m.id)
      from public.email_messages m
      join public.fan_contacts c on c.id = m.fan_id
      join public.email_accounts a on a.artist_id = m.artist_id
      left join public.emails e on e.id = m.email_id
     where m.batch = v_batch and m.status = 'sending'));
end $$;

-- email_sent: as in 0012, and the wait for a fan's next email is counted from
-- when this one really went, in case it was held back by a daily limit.
create or replace function public.email_sent(p_results jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_emails uuid[];
begin
  with r as (select (x->>'id')::uuid as id, x->>'provider' as provider, left(x->>'error', 300) as error from jsonb_array_elements(p_results) x),
  done as (
    update public.email_messages m
       set status = case when m.status <> 'sending' then m.status when r.error is null then 'sent' else 'failed' end,
           provider_id = coalesce(m.provider_id, r.provider),
           error = coalesce(m.error, r.error),
           sent_at = case when r.error is null then coalesce(m.sent_at, now()) else m.sent_at end
      from r where m.id = r.id
    returning m.email_id, m.fan_id, m.step_id, m.status),
  moved as (
    update public.email_sequence_fans f set since = now(), next_at = now() + (f.next_at - f.since)
      from done d join public.email_sequence_steps s on s.id = d.step_id
     where d.status = 'sent' and f.fan_id = d.fan_id and f.funnel_id = s.funnel_id and f.next_at is not null and not f.fresh)
  select array_agg(distinct email_id) into v_emails from done where email_id is not null;

  update public.emails e set status = 'sent', finished_at = now()
   where e.id = any (v_emails) and e.status = 'sending'
     and not exists (select 1 from public.email_messages m where m.email_id = e.id and m.status in ('queued', 'sending'));
end $$;

-- email_stats: as in 0012. A sequence's later emails have their own numbers
-- (email_sequence_stats); its first email counts as a welcome.
create or replace function public.email_stats()
returns table (email_id uuid, waiting bigint, sent bigint, delivered bigint, bounced bigint, complained bigint, unsubscribed bigint, not_sent bigint)
language sql stable security invoker set search_path = '' as $$
  select m.email_id,
         count(*) filter (where m.status in ('queued', 'sending')),
         count(*) filter (where m.status in ('sent', 'delivered', 'bounced', 'complained')),
         count(*) filter (where m.status in ('delivered', 'complained')),
         count(*) filter (where m.status = 'bounced'),
         count(*) filter (where m.status = 'complained'),
         count(*) filter (where m.unsubscribed_at is not null and m.status <> 'complained'),
         count(*) filter (where m.status in ('failed', 'skipped'))
    from public.email_messages m
   where m.artist_id = (select auth.uid()) and m.kind <> 'sequence'
   group by m.email_id
$$;

-- ---------- the admin side (replaces 0014's) ----------------------------------------------

-- As in 0014, with the song, the download and which funnel's sequence it's from.
drop function public.email_admin_sent(uuid);
create function public.email_admin_sent(p_artist uuid)
returns table (email_id uuid, kind text, status text, subject text, body text, button_label text, button_url text, city text, first_at timestamptz, last_at timestamptz,
               total bigint, sent bigint, bounced bigint, complained bigint, unsubscribed bigint,
               song_title text, song_url text, gift_url text, step_id uuid, funnel_name text)
language sql stable security definer set search_path = '' as $$
  select m.email_id, m.kind, coalesce(e.status, 'sent'), coalesce(e.subject, m.subject), coalesce(e.body, m.body),
         coalesce(e.button_label, m.button_label, ''), coalesce(e.button_url, m.button_url, ''), coalesce(e.city, ''),
         min(m.created_at), max(m.created_at), count(*),
         count(*) filter (where m.status in ('sent', 'delivered', 'bounced', 'complained')),
         count(*) filter (where m.status = 'bounced'),
         count(*) filter (where m.status = 'complained'),
         count(*) filter (where m.unsubscribed_at is not null and m.status <> 'complained'),
         coalesce(m.song_title, ''), coalesce(m.song_url, ''), coalesce(m.gift_url, ''), m.step_id, f.name
    from public.email_messages m
    left join public.emails e on e.id = m.email_id
    left join public.email_sequence_steps s on s.id = m.step_id
    left join public.funnels f on f.id = s.funnel_id
   where m.artist_id = p_artist
   group by 1, 2, 3, 4, 5, 6, 7, 8, 16, 17, 18, 19, 20
   order by max(m.created_at) desc
   limit 100
$$;
revoke execute on function public.email_admin_sent(uuid) from public, anon, authenticated;
grant execute on function public.email_admin_sent(uuid) to service_role;

-- One artist's sequences: the emails fans are set to get. Drafts that have never
-- been turned on aren't here.
create function public.email_admin_sequences(p_artist uuid)
returns table (funnel_id uuid, funnel_name text, status text, part_way bigint, finished bigint, emails jsonb)
language sql stable security definer set search_path = '' as $$
  select q.funnel_id, f.name, q.status,
         (select count(*) from public.email_sequence_fans x where x.funnel_id = q.funnel_id and x.finished_at is null and x.left_at is null),
         (select count(*) from public.email_sequence_fans x where x.funnel_id = q.funnel_id and x.finished_at is not null),
         (select jsonb_agg(jsonb_build_object('id', s.id, 'wait', s.wait_days, 'subject', s.subject, 'body', s.body, 'button_label', s.button_label, 'button_url', s.button_url,
                                              'song_title', s.song_title, 'song_cover', s.song_cover, 'song_url', s.song_url) order by s.position)
            from public.email_sequence_steps s where s.funnel_id = q.funnel_id and s.removed_at is null)
    from public.email_sequences q
    join public.funnels f on f.id = q.funnel_id
   where q.artist_id = p_artist and q.status <> 'off'
   order by f.name
$$;
revoke execute on function public.email_admin_sequences(uuid) from public, anon, authenticated;
grant execute on function public.email_admin_sequences(uuid) to service_role;
