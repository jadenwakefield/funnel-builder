-- 0018: fan paths (docs/FAN-PATHS.md). What a fan says and does decides what
-- they get next:
--   * a survey can be answered on a funnel page, right after joining;
--   * an email can go only to fans who gave certain answers;
--   * listening parties, with their reminders;
--   * applications (a survey with a price), with a yes or no from the artist;
--   * what an artist tells us about themselves, for the AI that writes their words.
-- Needs 0016. Changes nothing for fans until an artist uses one of these. Safe
-- to run before the new code goes online.
-- Rules:
--   * RLS on. Artists read and write their own rows. Everything a fan does goes
--     through functions only the server can call.
--   * A fan is known by a random key: the id of an email we sent them, or the
--     token given to their own device when they joined. Neither says who they are.

-- ---------- who is this fan ---------------------------------------------------

create function public.fan_by_key(p_artist uuid, p_key uuid) returns uuid
language sql stable security definer set search_path = '' as $$
  select coalesce(
    (select c.id from public.fan_contacts c where c.unsubscribe_token = p_key and c.artist_id = p_artist),
    (select c.id from public.email_messages m join public.fan_contacts c on c.id = m.fan_id
      where m.id = p_key and m.artist_id = p_artist and c.artist_id = p_artist))
$$;
revoke execute on function public.fan_by_key(uuid, uuid) from public, anon, authenticated;

-- ---------- surveys that are applications ---------------------------------------

alter table public.surveys
  add column purpose text not null default 'survey' check (purpose in ('survey', 'application')),
  add column price text not null default '' check (char_length(price) <= 60); -- "From $300 AUD", shown first
grant insert (purpose, price), update (price) on public.surveys to authenticated;

alter table public.survey_answers
  add column decision text check (decision in ('yes', 'no')),
  add column decided_at timestamptz;

-- ---------- listening parties -----------------------------------------------------

create table public.events (
  id uuid primary key default gen_random_uuid(),
  artist_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  title text not null default '' check (char_length(title) <= 100),
  about text not null default '' check (char_length(about) <= 1000),
  starts_at timestamptz,
  zone text not null default 'Australia/Sydney' check (char_length(zone) <= 60), -- where the artist is, for the time in emails
  minutes integer not null default 60 check (minutes between 10 and 600),
  watch_url text not null default '' check (watch_url = '' or (watch_url ~* '^https?://' and char_length(watch_url) <= 2000)),
  replay_url text not null default '' check (replay_url = '' or (replay_url ~* '^https?://' and char_length(replay_url) <= 2000)),
  emails jsonb not null default '{}'::jsonb check (jsonb_typeof(emails) = 'object' and octet_length(emails::text) <= 100000), -- the artist's own words, if they changed ours
  version integer not null default 0,
  closed_at timestamptz, -- called off
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index events_artist_idx on public.events (artist_id, created_at desc);
create index events_soon_idx on public.events (starts_at) where closed_at is null;
alter table public.events enable row level security;
create policy events_own_select on public.events for select to authenticated using (artist_id = (select auth.uid()));
create policy events_own_insert on public.events for insert to authenticated with check (artist_id = (select auth.uid()));
create policy events_own_update on public.events for update to authenticated using (artist_id = (select auth.uid())) with check (artist_id = (select auth.uid()));
create policy events_own_delete on public.events for delete to authenticated using (artist_id = (select auth.uid()));
revoke all on public.events from anon, authenticated;
grant select, delete on public.events to authenticated;
grant insert (title, about, starts_at, zone, minutes, watch_url, replay_url, emails),
      update (title, about, starts_at, zone, minutes, watch_url, replay_url, emails, version, closed_at, updated_at) on public.events to authenticated;

create table public.event_fans (
  event_id uuid not null references public.events (id) on delete cascade,
  fan_id uuid not null references public.fan_contacts (id) on delete cascade,
  artist_id uuid not null references auth.users (id) on delete cascade,
  saved_at timestamptz not null default now(),
  came_at timestamptz, -- pressed Watch while it was on
  primary key (event_id, fan_id)
);
create index event_fans_fan_idx on public.event_fans (fan_id);
create index event_fans_artist_idx on public.event_fans (artist_id);
alter table public.event_fans enable row level security;
create policy event_fans_own_select on public.event_fans for select to authenticated using (artist_id = (select auth.uid()));
revoke all on public.event_fans from anon, authenticated;
grant select on public.event_fans to authenticated;

-- ---------- the queue learns two new kinds of email -----------------------------------
-- 'event': a party's emails. 'direct': the artist's yes or no to one person.
-- expires_at: a reminder that's too late isn't sent.
alter table public.email_messages
  add column event_id uuid references public.events (id) on delete set null,
  add column event_mail text check (event_mail in ('saved', 'day', 'hour', 'replay')),
  add column event_at timestamptz, -- the start time it was about, so a moved party reminds again
  add column expires_at timestamptz;
alter table public.email_messages drop constraint email_messages_kind_check;
alter table public.email_messages add constraint email_messages_kind_check check (kind in ('welcome', 'broadcast', 'sequence', 'event', 'direct'));
alter table public.email_messages add constraint email_messages_event_key unique (event_id, event_mail, event_at, fan_id);

-- ---------- which fans an email is for ---------------------------------------------------
-- who: {"survey": id, "q": question id, "any": ["answer", ...], "rest": true|false}
--   any   fans who gave one of these answers
--   rest  and fans who haven't answered that question
-- Empty means everyone.
alter table public.email_sequence_steps add column who jsonb check (jsonb_typeof(who) = 'object');
alter table public.emails add column who jsonb check (jsonb_typeof(who) = 'object');
grant insert (who), update (who) on public.emails to authenticated;

-- Is this email for this fan? No, too, if its button only leads to a survey
-- they've answered or a party they've saved a spot for.
create function public.email_fits(p_fan uuid, p_who jsonb, p_url text) returns boolean
language sql stable set search_path = '' as $$
  select (p_who is null or coalesce(
      (select exists (select 1 from jsonb_array_elements_text(x.a->'a') v where p_who->'any' ? v)
         from (select e.a from public.survey_answers s cross join lateral jsonb_array_elements(s.answers) e(a)
                where s.fan_id = p_fan and s.survey_id::text = p_who->>'survey' and e.a->>'id' = p_who->>'q' limit 1) x),
      p_who->'rest' = 'true'::jsonb, false))
    and not exists (select 1 from public.survey_answers s where s.fan_id = p_fan and s.survey_id::text = lower(substring(p_url from '/s/([0-9a-fA-F]{8}(?:-[0-9a-fA-F]{4}){3}-[0-9a-fA-F]{12})')))
    and not exists (select 1 from public.event_fans f where f.fan_id = p_fan and f.event_id::text = lower(substring(p_url from '/e/([0-9a-fA-F]{8}(?:-[0-9a-fA-F]{4}){3}-[0-9a-fA-F]{12})')))
$$;
revoke execute on function public.email_fits(uuid, jsonb, text) from public, anon;
grant execute on function public.email_fits(uuid, jsonb, text) to authenticated; -- for the counts; RLS still applies

-- The next email for this fan. The first one is always for everyone.
drop function public.email_sequence_next(uuid, uuid[]);
create function public.email_sequence_next(p_funnel uuid, p_had uuid[], p_fan uuid) returns table (step_id uuid, wait_days integer)
language sql stable set search_path = '' as $$
  select s.id, s.wait_days from public.email_sequence_steps s
   where s.funnel_id = p_funnel and s.removed_at is null and s.id <> all (p_had)
     and (s.position > 0 or p_had = '{}')
     and (s.position = 0 or public.email_fits(p_fan, s.who, s.button_url))
   order by s.position limit 1
$$;
revoke execute on function public.email_sequence_next(uuid, uuid[], uuid) from public, anon, authenticated;

create or replace function public.email_sequence_plan(p_funnel uuid, p_fan uuid) returns void
language sql security definer set search_path = '' as $$
  update public.email_sequence_fans f
     set next_step = n.step_id,
         next_at = case when n.step_id is null then null when f.fresh then f.since else f.since + make_interval(days => n.wait_days) end,
         finished_at = case when n.step_id is null then now() end
    from public.email_sequence_fans o
    left join lateral public.email_sequence_next(o.funnel_id, o.had, o.fan_id) n on true
   where o.funnel_id = p_funnel and (p_fan is null or o.fan_id = p_fan)
     and o.finished_at is null and o.left_at is null
     and f.funnel_id = o.funnel_id and f.fan_id = o.fan_id
$$;

-- A fan answered a survey or saved a spot, so what's next for them may change.
-- Someone who had finished carries on if there's now an email just for them.
create function public.email_fan_changed(p_fan uuid, p_survey uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v uuid;
begin
  update public.email_sequence_fans f set finished_at = null, since = now()
   where f.fan_id = p_fan and f.finished_at is not null and f.left_at is null
     and exists (select 1 from public.email_sequence_steps s
                  where s.funnel_id = f.funnel_id and s.removed_at is null and s.position > 0 and s.id <> all (f.had)
                    and s.who->>'survey' = p_survey::text and public.email_fits(p_fan, s.who, s.button_url));
  for v in select f.funnel_id from public.email_sequence_fans f where f.fan_id = p_fan and f.finished_at is null and f.left_at is null loop
    perform public.email_sequence_plan(v, p_fan);
  end loop;
end $$;
revoke execute on function public.email_fan_changed(uuid, uuid) from public, anon, authenticated;

-- As in 0015, with who each email is for.
create or replace function public.email_sequence_on(p_funnel_id uuid, p_version integer) returns void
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
  insert into public.email_sequence_steps as s (id, funnel_id, artist_id, position, wait_days, subject, body, button_label, button_url, song_title, song_cover, song_url, who)
  select (x->>'id')::uuid, p_funnel_id, v.artist_id, (i - 1)::integer,
         case when i = 1 then 0 else greatest(coalesce((x->>'wait')::integer, 1), 1) end,
         x->>'subject', x->>'body', coalesce(x->>'button_label', ''), coalesce(x->>'button_url', ''),
         coalesce(x->>'song_title', ''), coalesce(x->>'song_cover', ''), coalesce(x->>'song_url', ''),
         case when i > 1 and jsonb_typeof(x->'who') = 'object' then x->'who' end
    from jsonb_array_elements(v.draft) with ordinality as e(x, i)
  on conflict (id) do update set
    position = excluded.position, wait_days = excluded.wait_days, subject = excluded.subject, body = excluded.body,
    button_label = excluded.button_label, button_url = excluded.button_url,
    song_title = excluded.song_title, song_cover = excluded.song_cover, song_url = excluded.song_url, who = excluded.who, removed_at = null;

  -- After a pause, everyone carries on with as long left to wait as they had.
  if v.status = 'paused' then
    update public.email_sequence_fans f set since = f.since + greatest(now() - greatest(v.paused_at, f.since), interval '0')
     where f.funnel_id = p_funnel_id and f.finished_at is null and f.left_at is null;
  end if;
  update public.email_sequences set status = 'on', paused_at = null, updated_at = now() where funnel_id = p_funnel_id;
  perform public.email_sequence_plan(p_funnel_id, null);
end $$;

-- As in 0015, counting only fans each email is for.
create or replace function public.email_sequence_can_add(p_funnel_id uuid) returns table (step_id uuid, everyone bigint, here bigint)
language sql stable security invoker set search_path = '' as $$
  select s.id, count(c.id), count(c.id) filter (where c.funnel_id = p_funnel_id)
    from public.email_sequence_steps s
    left join (
      select c.id, c.funnel_id, f.had
        from public.fan_contacts c
        left join public.email_sequence_fans f on f.fan_id = c.id and f.funnel_id = p_funnel_id
       where c.artist_id = (select auth.uid()) and c.unsubscribed_at is null and c.email_status = 'ok'
         and (f.fan_id is null or f.finished_at is not null or f.left_at is not null)
    ) c on (c.had is null or s.id <> all (c.had)) and public.email_fits(c.id, s.who, s.button_url)
   where s.funnel_id = p_funnel_id and s.removed_at is null
   group by s.id
$$;

create or replace function public.email_sequence_add(p_funnel_id uuid, p_step uuid, p_here boolean, p_gift text) returns integer
language plpgsql security definer set search_path = '' as $$
declare
  v public.email_sequences;
  v_step public.email_sequence_steps;
  v_before uuid[];
  v_total integer;
begin
  select * into v from public.email_sequences q where q.funnel_id = p_funnel_id and q.artist_id = auth.uid() for update;
  if v.funnel_id is null then raise exception 'sequence not found' using errcode = 'P0002'; end if;
  if v.status <> 'on' then raise exception 'not on' using errcode = 'P0001'; end if;
  if not exists (select 1 from public.email_accounts a where a.artist_id = v.artist_id and a.paused_at is null) then
    raise exception 'sending paused' using errcode = 'P0001';
  end if;
  select * into v_step from public.email_sequence_steps s where s.id = p_step and s.funnel_id = p_funnel_id and s.removed_at is null;
  if v_step.id is null then raise exception 'email not found' using errcode = 'P0002'; end if;
  select coalesce(array_agg(s.id), '{}') into v_before from public.email_sequence_steps s
   where s.funnel_id = p_funnel_id and s.removed_at is null and s.position < v_step.position;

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
             and public.email_fits(c.id, v_step.who, v_step.button_url)
        ) r
    ) w
  on conflict (funnel_id, fan_id) do update set
    had = f.had || excluded.had, fresh = true, since = excluded.since, next_step = excluded.next_step, next_at = excluded.next_at,
    finished_at = null, left_at = null;
  get diagnostics v_total = row_count;
  return v_total;
end $$;

create or replace function public.email_sequence_due(p_fan uuid default null) returns integer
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
    from due d left join lateral public.email_sequence_next(d.funnel_id, d.had, d.fan_id) n on true
   where f.funnel_id = d.funnel_id and f.fan_id = d.fan_id;
  get diagnostics v_count = row_count;
  return v_count;
end $$;

-- ---------- surveys, from an email or a funnel page (replaces 0016's) ----------------------

create or replace function public.survey_open(p_survey uuid, p_message uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v public.surveys;
  v_fan public.fan_contacts;
begin
  select * into v from public.surveys s where s.id = p_survey;
  if v.id is null then return null; end if;
  select c.* into v_fan from public.fan_contacts c where c.id = public.fan_by_key(v.artist_id, p_message);
  return jsonb_build_object(
    'title', v.title, 'intro', v.intro, 'questions', v.questions,
    'thanks', v.thanks, 'link_label', v.link_label, 'link_url', v.link_url,
    'purpose', v.purpose, 'price', v.price,
    'closed', v.closed_at is not null,
    'fan', v_fan.id is not null,
    'answered', exists (select 1 from public.survey_answers a where a.survey_id = v.id and a.fan_id = v_fan.id),
    'decided', exists (select 1 from public.survey_answers a where a.survey_id = v.id and a.fan_id = v_fan.id and a.decision is not null),
    'artist', coalesce(
      (select a.from_name from public.email_accounts a where a.artist_id = v.artist_id),
      (select p.display_name from public.profiles p where p.user_id = v.artist_id)),
    'theme', (select f.published->'theme' from public.funnels f
               where f.artist_id = v.artist_id and f.published is not null
               order by (f.id = v_fan.funnel_id) desc nulls last, f.published_at desc nulls last limit 1)
  );
end $$;

-- 'decided': the artist has already said yes or no, so an application can't change under them.
create or replace function public.survey_answer(p_survey uuid, p_message uuid, p_answers jsonb, p_city text) returns text
language plpgsql security definer set search_path = '' as $$
declare
  v public.surveys;
  v_fan uuid;
begin
  select * into v from public.surveys s where s.id = p_survey for share;
  if v.id is null or v.closed_at is not null then return 'closed'; end if;
  select c.id into v_fan from public.fan_contacts c where c.id = public.fan_by_key(v.artist_id, p_message) for update;
  if v_fan is null then return 'no fan'; end if;
  if exists (select 1 from public.survey_answers a where a.survey_id = v.id and a.fan_id = v_fan and a.decision is not null) then return 'decided'; end if;
  insert into public.survey_answers as a (survey_id, artist_id, fan_id, answers)
  values (v.id, v.artist_id, v_fan, p_answers)
  on conflict (survey_id, fan_id) do update set answers = excluded.answers, answered_at = now();
  if btrim(coalesce(p_city, '')) <> '' then
    update public.fan_contacts set city = left(btrim(p_city), 80) where id = v_fan;
  end if;
  perform public.email_fan_changed(v_fan, v.id);
  return 'saved';
end $$;

-- The artist's yes or no to one application, with the email that tells them.
create function public.application_decide(p_answer uuid, p_yes boolean, p_subject text, p_body text, p_label text, p_url text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v public.survey_answers;
  v_id uuid;
begin
  select a.* into v from public.survey_answers a join public.surveys s on s.id = a.survey_id and s.purpose = 'application'
   where a.id = p_answer and a.artist_id = auth.uid() for update of a;
  if v.id is null then raise exception 'not found' using errcode = 'P0002'; end if;
  if v.decision is not null then raise exception 'already decided' using errcode = 'P0001'; end if;
  if not exists (select 1 from public.email_accounts a where a.artist_id = v.artist_id) then raise exception 'no sender' using errcode = 'P0001'; end if;
  if exists (select 1 from public.email_accounts a where a.artist_id = v.artist_id and a.paused_at is not null) then raise exception 'sending paused' using errcode = 'P0001'; end if;
  if btrim(coalesce(p_subject, '')) = '' or btrim(coalesce(p_body, '')) = '' then raise exception 'empty email' using errcode = 'P0001'; end if;
  if coalesce(p_url, '') <> '' and p_url !~* '^https?://' then raise exception 'bad link' using errcode = 'P0001'; end if;
  if not exists (select 1 from public.fan_contacts c where c.id = v.fan_id and c.unsubscribed_at is null and c.email_status = 'ok') then
    raise exception 'fan left' using errcode = 'P0001';
  end if;
  update public.survey_answers set decision = case when p_yes then 'yes' else 'no' end, decided_at = now() where id = v.id;
  insert into public.email_messages (artist_id, fan_id, kind, subject, body, button_label, button_url)
  values (v.artist_id, v.fan_id, 'direct', left(p_subject, 150), left(p_body, 20000), nullif(left(coalesce(p_label, ''), 40), ''), nullif(p_url, ''))
  returning id into v_id;
  return v_id;
end $$;
revoke execute on function public.application_decide(uuid, boolean, text, text, text, text) from public, anon;
grant execute on function public.application_decide(uuid, boolean, text, text, text, text) to authenticated;

-- ---------- what a live page may know about the fan on it ------------------------------------
-- Only for somebody holding their key: which of this artist's surveys and parties
-- they've done. Their name and when they joined only with the key from an email we
-- sent them: anyone can type an address into a form and be given its token.
create function public.fan_hello(p_slug text, p_key uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'name', case when c.unsubscribe_token = p_key then '' else coalesce(c.name, '') end,
    'since', case when c.unsubscribe_token = p_key then null else c.created_at end,
    'surveys', coalesce((select jsonb_agg(a.survey_id) from public.survey_answers a where a.fan_id = c.id), '[]'::jsonb),
    'parties', coalesce((select jsonb_agg(e.event_id) from public.event_fans e where e.fan_id = c.id), '[]'::jsonb))
    from public.funnels f
    join public.fan_contacts c on c.id = public.fan_by_key(f.artist_id, p_key)
   where f.slug = p_slug and f.published is not null
$$;
revoke execute on function public.fan_hello(text, uuid) from public, anon, authenticated;
grant execute on function public.fan_hello(text, uuid) to service_role;

-- ---------- a fan and a party (server only) -----------------------------------------------------

create function public.event_open(p_event uuid, p_key uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v public.events;
  v_fan public.fan_contacts;
begin
  select * into v from public.events e where e.id = p_event;
  if v.id is null then return null; end if;
  select c.* into v_fan from public.fan_contacts c where c.id = public.fan_by_key(v.artist_id, p_key);
  return jsonb_build_object(
    'title', v.title, 'about', v.about, 'starts_at', v.starts_at, 'minutes', v.minutes,
    'replay', v.replay_url <> '', 'closed', v.closed_at is not null, 'ready', v.starts_at is not null,
    'fan', v_fan.id is not null,
    'saved', exists (select 1 from public.event_fans f where f.event_id = v.id and f.fan_id = v_fan.id),
    'artist', coalesce(
      (select a.from_name from public.email_accounts a where a.artist_id = v.artist_id),
      (select p.display_name from public.profiles p where p.user_id = v.artist_id)),
    'theme', (select f.published->'theme' from public.funnels f where f.artist_id = v.artist_id and f.published is not null
               order by (f.published::text like '%' || v.id || '%') desc, f.published_at desc nulls last limit 1),
    -- Where somebody we don't know can save a spot.
    'page', (select f.slug from public.funnels f where f.artist_id = v.artist_id and f.published is not null and f.published::text like '%' || v.id || '%'
              order by f.published_at desc nulls last limit 1)
  );
end $$;
revoke execute on function public.event_open(uuid, uuid) from public, anon, authenticated;
grant execute on function public.event_open(uuid, uuid) to service_role;

create function public.event_save(p_event uuid, p_key uuid) returns text
language plpgsql security definer set search_path = '' as $$
declare
  v public.events;
  v_fan uuid;
begin
  select * into v from public.events e where e.id = p_event for share;
  if v.id is null or v.closed_at is not null or v.starts_at is null or now() > v.starts_at + make_interval(mins => v.minutes) then return 'closed'; end if;
  v_fan := public.fan_by_key(v.artist_id, p_key);
  if v_fan is null then return 'no fan'; end if;
  insert into public.event_fans (event_id, fan_id, artist_id) values (v.id, v_fan, v.artist_id) on conflict do nothing;
  if not found then return 'already'; end if;
  perform public.email_fan_changed(v_fan, null);
  return 'saved';
end $$;
revoke execute on function public.event_save(uuid, uuid) from public, anon, authenticated;
grant execute on function public.event_save(uuid, uuid) to service_role;

-- Where the Watch button goes: the stream while it's on (doors open 10 minutes
-- early, and it can run half an hour over), the replay after. Null: not yet.
create function public.event_watch(p_event uuid, p_key uuid) returns text
language plpgsql security definer set search_path = '' as $$
declare
  v public.events;
  v_fan uuid;
begin
  select * into v from public.events e where e.id = p_event;
  if v.id is null or v.closed_at is not null or v.starts_at is null or now() < v.starts_at - interval '10 minutes' then return null; end if;
  v_fan := public.fan_by_key(v.artist_id, p_key);
  if v_fan is null then return null; end if;
  if v.watch_url <> '' and now() < v.starts_at + make_interval(mins => v.minutes + 30) then
    insert into public.event_fans as f (event_id, fan_id, artist_id, came_at) values (v.id, v_fan, v.artist_id, now())
    on conflict (event_id, fan_id) do update set came_at = coalesce(f.came_at, now());
    return v.watch_url;
  end if;
  return nullif(v.replay_url, '');
end $$;
revoke execute on function public.event_watch(uuid, uuid) from public, anon, authenticated;
grant execute on function public.event_watch(uuid, uuid) to service_role;

-- Reminders that are due now: the day before, and an hour before. Only for fans
-- who saved a spot before then, so nobody gets two emails in a row.
create function public.event_due() returns table (event_id uuid, mail text)
language sql stable security definer set search_path = '' as $$
  select e.id, m.mail
    from public.events e
    cross join (values ('day', interval '24 hours', interval '3 hours'), ('hour', interval '1 hour', interval '0')) m(mail, opens, shuts)
   where e.closed_at is null and now() >= e.starts_at - m.opens and now() < e.starts_at - m.shuts
     and exists (select 1 from public.email_accounts a where a.artist_id = e.artist_id and a.paused_at is null)
     and exists (
       select 1 from public.event_fans f join public.fan_contacts c on c.id = f.fan_id and c.unsubscribed_at is null and c.email_status = 'ok'
        where f.event_id = e.id and f.saved_at < e.starts_at - m.opens
          and not exists (select 1 from public.email_messages x where x.event_id = e.id and x.event_mail = m.mail and x.event_at = e.starts_at and x.fan_id = f.fan_id))
$$;
revoke execute on function public.event_due() from public, anon, authenticated;
grant execute on function public.event_due() to service_role;

-- Queues one of a party's emails: to one fan (p_key), or to everyone it's for.
-- Nobody gets the same one twice.
create function public.event_mail(p_event uuid, p_mail text, p_key uuid, p_subject text, p_body text, p_label text, p_url text) returns integer
language plpgsql security definer set search_path = '' as $$
declare
  v public.events;
  v_fan uuid;
  v_count integer;
begin
  select * into v from public.events e where e.id = p_event for update;
  if v.id is null or v.starts_at is null or v.closed_at is not null then return 0; end if;
  if not exists (select 1 from public.email_accounts a where a.artist_id = v.artist_id) then return 0; end if;
  if p_key is not null then
    v_fan := public.fan_by_key(v.artist_id, p_key);
    if v_fan is null then return 0; end if;
  end if;
  insert into public.email_messages (artist_id, fan_id, kind, event_id, event_mail, event_at, subject, body, button_label, button_url, expires_at)
  select v.artist_id, f.fan_id, 'event', v.id, p_mail, v.starts_at, left(p_subject, 150), left(p_body, 20000), left(p_label, 40), p_url,
         case p_mail when 'day' then v.starts_at - interval '2 hours' when 'hour' then v.starts_at + interval '15 minutes' when 'saved' then v.starts_at + make_interval(mins => v.minutes) end
    from public.event_fans f
    join public.fan_contacts c on c.id = f.fan_id and c.unsubscribed_at is null and c.email_status = 'ok'
   where f.event_id = v.id and (v_fan is null or f.fan_id = v_fan)
     and case p_mail when 'day' then f.saved_at < v.starts_at - interval '24 hours'
                     when 'hour' then f.saved_at < v.starts_at - interval '1 hour'
                     when 'replay' then f.came_at is null
                     else v_fan is not null end
  on conflict (event_id, event_mail, event_at, fan_id) do nothing;
  get diagnostics v_count = row_count;
  return v_count;
end $$;
revoke execute on function public.event_mail(uuid, text, uuid, text, text, text, text) from public, anon, authenticated;
grant execute on function public.event_mail(uuid, text, uuid, text, text, text, text) to service_role;

-- ---------- the queue (replaces 0015's) ------------------------------------------------------------

-- email_claim: as in 0015, and: party emails and replies to applications go
-- ahead of the rest, and a reminder that's too late is skipped.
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
     where m.status = 'queued' and m.kind <> 'broadcast' and (
       (m.kind = 'welcome' and m.step_id is null and m.created_at < now() - interval '2 days')
       or not exists (select 1 from public.fan_contacts c where c.id = m.fan_id and c.unsubscribed_at is null and c.email_status = 'ok'));
    update public.email_messages m set status = 'skipped', error = 'too late'
     where m.status = 'queued' and m.kind = 'event' and (
       m.expires_at < now() or not exists (select 1 from public.events e where e.id = m.event_id and e.closed_at is null and (m.event_mail = 'replay' or e.starts_at = m.event_at)));
    update public.email_messages m set status = 'skipped', error = 'email deleted'
     where m.status = 'queued' and m.kind in ('welcome', 'sequence') and (
       (m.kind = 'sequence' and m.step_id is null)
       or exists (select 1 from public.email_sequence_steps s where s.id = m.step_id and s.removed_at is not null));
    update public.email_messages set status = 'sending', batch = v_batch, claimed_at = now(), first_claimed_at = now()
     where id in (
       select m.id from public.email_messages m
         join public.email_accounts a on a.artist_id = m.artist_id and a.paused_at is null
        where m.status = 'queued' and m.kind <> 'broadcast'
          and (m.step_id is null or exists (
            select 1 from public.email_sequence_steps s join public.email_sequences q on q.funnel_id = s.funnel_id
             where s.id = m.step_id and q.status = 'on'))
        order by (m.kind <> 'sequence') desc, m.created_at limit 100 for update of m skip locked);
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

-- As in 0015, leaving the new kinds out of the welcome email's numbers.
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
   where m.artist_id = (select auth.uid()) and m.kind in ('welcome', 'broadcast')
   group by m.email_id
$$;

-- ---------- the AI that writes an artist's words --------------------------------------------------

-- What they told us about themselves, kept so they only write it once.
create table public.artist_about (
  artist_id uuid primary key default auth.uid() references auth.users (id) on delete cascade,
  about text not null default '' check (char_length(about) <= 6000),
  updated_at timestamptz not null default now()
);
alter table public.artist_about enable row level security;
create policy artist_about_own on public.artist_about for all to authenticated using (artist_id = (select auth.uid())) with check (artist_id = (select auth.uid()));
revoke all on public.artist_about from anon, authenticated;
grant select, insert, update on public.artist_about to authenticated;

-- One row each time it writes, so one artist can't run up the bill. No words kept.
create table public.ai_uses (
  id uuid primary key default gen_random_uuid(),
  artist_id uuid not null references auth.users (id) on delete cascade,
  tokens_in integer not null default 0,
  tokens_out integer not null default 0,
  created_at timestamptz not null default now()
);
create index ai_uses_artist_idx on public.ai_uses (artist_id, created_at desc);
alter table public.ai_uses enable row level security;
revoke all on public.ai_uses from anon, authenticated;

-- Null: they've had their share for the last 30 days.
create function public.ai_start(p_artist uuid, p_limit integer) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_id uuid;
begin
  perform pg_advisory_xact_lock(hashtextextended('ai:' || p_artist::text, 0));
  if (select count(*) from public.ai_uses u where u.artist_id = p_artist and u.created_at > now() - interval '30 days') >= p_limit then return null; end if;
  insert into public.ai_uses (artist_id) values (p_artist) returning id into v_id;
  return v_id;
end $$;
revoke execute on function public.ai_start(uuid, integer) from public, anon, authenticated;
grant execute on function public.ai_start(uuid, integer) to service_role;
