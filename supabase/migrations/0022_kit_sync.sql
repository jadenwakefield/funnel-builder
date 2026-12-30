-- 0022: an artist's own Kit list and their Fans list kept the same (docs/KIT.md).
-- Adds tables, triggers and functions. Safe to run before the new code goes
-- online: nothing moves until an artist connects Kit and picks forms.
-- Rules:
--   * RLS on. Artists see that Kit is connected and how it's going. Only the
--     server writes, and nobody signed in can read the (scrambled) key.
--   * Leaving wins. A fan who unsubscribes on either list is taken off the other.
--     Only the fan can undo it, by joining again.
--   * People from Kit come in only from the forms the artist picked. They get no
--     welcome email and set off no phone alert.
--   * The sync can never stop a fan from joining, unsubscribing or being removed.
--   * Removing a fan here doesn't touch Kit, and Kit doesn't bring them back.

create table public.kit_links (
  artist_id uuid primary key references auth.users (id) on delete cascade,
  key_sealed text not null, -- AES-GCM, src/lib/kit/seal.ts
  account_name text not null default '' check (char_length(account_name) <= 120),
  everyone boolean not null default false, -- true: anyone in Kit, whatever form
  forms bigint[] not null default '{}',
  started_at timestamptz, -- null: forms not picked yet, so nothing moves
  pull jsonb, -- where the current look through Kit has got to
  looked_at timestamptz, -- the last look that finished
  full_at timestamptz, -- the last look at everyone, not only what's new
  next_at timestamptz not null default now(),
  busy_until timestamptz not null default now(),
  problem text check (problem in ('key', 'access', 'limit', 'down')),
  connected_at timestamptz not null default now()
);
alter table public.kit_links enable row level security;
create policy kit_links_own_select on public.kit_links for select to authenticated using (artist_id = (select auth.uid()));
revoke all on public.kit_links from anon, authenticated;
grant select (artist_id, account_name, everyone, forms, started_at, looked_at, problem, connected_at) on public.kit_links to authenticated;

-- Fans to look up in Kit. A row goes once Kit agrees with the Fans list.
create table public.kit_jobs (
  fan_id uuid primary key references public.fan_contacts (id) on delete cascade,
  artist_id uuid not null references public.kit_links (artist_id) on delete cascade,
  rev bigint not null default 1, -- goes up when the fan changes again meanwhile
  tries integer not null default 0,
  wait_until timestamptz not null default now()
);
create index kit_jobs_artist_idx on public.kit_jobs (artist_id, wait_until);
alter table public.kit_jobs enable row level security;
revoke all on public.kit_jobs from anon, authenticated;

-- Fans the artist removed here, so Kit doesn't bring them back. Scrambled
-- addresses, as in fan_blocks (0013).
create table public.kit_removed (
  artist_id uuid not null references public.kit_links (artist_id) on delete cascade,
  email_hash text not null check (email_hash ~ '^[0-9a-f]{64}$'),
  removed_at timestamptz not null default now(),
  primary key (artist_id, email_hash)
);
alter table public.kit_removed enable row level security;
revoke all on public.kit_removed from anon, authenticated;

create function public.kit_job_queue() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'DELETE' then
    insert into public.kit_removed (artist_id, email_hash)
    select k.artist_id, public.email_hash(old.email) from public.kit_links k where k.artist_id = old.artist_id
    on conflict (artist_id, email_hash) do update set removed_at = now();
    return null;
  end if;
  if coalesce(current_setting('app.from_kit', true), '') = 'on' then return null; end if; -- Kit told us this
  insert into public.kit_jobs as j (fan_id, artist_id)
  select new.id, new.artist_id from public.kit_links k where k.artist_id = new.artist_id and k.started_at is not null
  on conflict (fan_id) do update set rev = j.rev + 1, tries = 0, wait_until = now();
  return null;
exception when others then
  raise warning 'kit job not queued: %', sqlstate;
  return null;
end $$;
revoke execute on function public.kit_job_queue() from public, anon, authenticated;
create trigger kit_job_queue after insert or delete or update of name, unsubscribed_at, last_joined_at on public.fan_contacts
  for each row execute function public.kit_job_queue();

-- A fan who came from Kit doesn't buzz the artist's phone either.
drop trigger fan_alert_queue on public.fan_contacts;
create trigger fan_alert_queue after insert on public.fan_contacts
  for each row when (new.source not in ('import', 'kit')) execute function public.fan_alert_queue();

-- As in 0012, but someone who left through Kit didn't leave because of the last
-- email from here, so it isn't marked against that email.
create or replace function public.fan_email_choice() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if old.unsubscribed_at is null and new.unsubscribed_at is not null then
    if coalesce(current_setting('app.from_kit', true), '') <> 'on' then
      update public.email_messages set unsubscribed_at = new.unsubscribed_at
       where id = (select m.id from public.email_messages m where m.fan_id = new.id and m.sent_at is not null order by m.created_at desc limit 1);
    end if;
  elsif old.unsubscribed_at is not null and new.unsubscribed_at is null and new.email_status = 'complained' then
    new.email_status := 'ok'; -- they joined again: a fresh yes
  end if;
  return new;
end $$;

-- The artist picked who comes over from Kit. The first time, everyone on the
-- Fans list is queued too. Either way, the next look is at everyone.
create function public.kit_start(p_artist uuid, p_everyone boolean, p_forms bigint[]) returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  v_first boolean;
begin
  select k.started_at is null into v_first from public.kit_links k where k.artist_id = p_artist for update;
  if v_first is null then return false; end if;
  update public.kit_links k
     set everyone = p_everyone, forms = case when p_everyone then '{}' else p_forms end, started_at = coalesce(k.started_at, now()),
         pull = null, full_at = null, next_at = now()
   where k.artist_id = p_artist;
  if v_first then
    insert into public.kit_jobs (fan_id, artist_id)
    select c.id, c.artist_id from public.fan_contacts c where c.artist_id = p_artist
    on conflict do nothing;
  end if;
  return true;
end $$;

-- The next artist with something to do, held for 2 minutes. Null: nobody.
create function public.kit_claim() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v public.kit_links;
begin
  select k.* into v from public.kit_links k
   where k.started_at is not null and k.busy_until <= now()
     and (k.next_at <= now() or (k.problem is null and exists (select 1 from public.kit_jobs j where j.artist_id = k.artist_id and j.wait_until <= now())))
   order by k.busy_until
   limit 1
   for update skip locked;
  if v.artist_id is null then return null; end if;
  update public.kit_links k set busy_until = now() + interval '2 minutes' where k.artist_id = v.artist_id;
  return jsonb_build_object('artist', v.artist_id, 'key', v.key_sealed, 'everyone', v.everyone, 'forms', to_jsonb(v.forms),
    'pull', v.pull, 'looked', v.looked_at, 'full', v.full_at, 'due', v.next_at <= now());
end $$;

-- Fans to look up, as they are now. One that isn't marked done comes round again,
-- a little later each time.
create function public.kit_jobs_take(p_artist uuid, p_limit integer) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v jsonb;
begin
  with next as (
    select j.fan_id from public.kit_jobs j where j.artist_id = p_artist and j.wait_until <= now()
     order by j.wait_until limit least(p_limit, 100) for update skip locked
  ), held as (
    update public.kit_jobs j set tries = j.tries + 1, wait_until = now() + least(j.tries + 1, 12) * interval '5 minutes'
      from next where j.fan_id = next.fan_id
    returning j.fan_id, j.rev)
  select jsonb_agg(jsonb_build_object('fan', h.fan_id, 'rev', h.rev, 'email', c.email, 'name', c.name,
           'gone', c.unsubscribed_at is not null, 'dead', c.email_status = 'bounced'))
    into v from held h join public.fan_contacts c on c.id = h.fan_id;
  return coalesce(v, '[]'::jsonb);
end $$;

-- Done, unless the fan changed again in the meantime.
create function public.kit_job_done(p_fan uuid, p_rev bigint) returns void
language sql security definer set search_path = '' as $$
  delete from public.kit_jobs j where j.fan_id = p_fan and j.rev = p_rev;
$$;

-- One page of people from Kit: [{email, name, at}].
--   'active'     on the artist's Kit list, since "at".
--   'cancelled'  they unsubscribed in Kit, at "at".
--   'complained' they pressed "spam" on an email from Kit.
create function public.kit_take(p_artist uuid, p_kind text, p_rows jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_added integer := 0;
  v_back integer := 0;
  v_left integer := 0;
begin
  if jsonb_typeof(p_rows) <> 'array' or jsonb_array_length(p_rows) > 1000 then raise exception 'too many rows' using errcode = 'P0001'; end if;
  if not exists (select 1 from public.kit_links k where k.artist_id = p_artist and k.started_at is not null) then
    return jsonb_build_object('added', 0, 'back', 0, 'left', 0); -- disconnected meanwhile
  end if;
  perform set_config('app.from_kit', 'on', true);

  create temporary table kit_rows on commit drop as
  select distinct on (email) email, name, at from (
    select lower(btrim(x->>'email')) as email, nullif(left(btrim(x->>'name'), 80), '') as name, least((x->>'at')::timestamptz, now()) as at
      from jsonb_array_elements(p_rows) x) r
   where email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' and char_length(email) <= 254
   order by email, at desc nulls last;

  if p_kind = 'active' then
    -- They left here, then signed up in Kit after that: a fresh yes. Not while
    -- Kit still has to be told that they left.
    update public.fan_contacts c set unsubscribed_at = null, opted_in_at = r.at, last_joined_at = greatest(c.last_joined_at, r.at)
      from kit_rows r
     where c.artist_id = p_artist and c.email = r.email and c.unsubscribed_at < r.at and c.email_status <> 'bounced'
       and not exists (select 1 from public.kit_jobs j where j.fan_id = c.id);
    get diagnostics v_back = row_count;

    insert into public.fan_contacts (artist_id, email, name, source, consent_text, opted_in_at, last_joined_at)
    select p_artist, r.email, r.name, 'kit',
           'Joined your list in Kit' || coalesce(' on ' || to_char(r.at at time zone 'Australia/Sydney', 'FMDD Mon YYYY'), '') || '.',
           coalesce(r.at, now()), coalesce(r.at, now())
      from kit_rows r
     where not exists (select 1 from public.fan_blocks b where b.artist_id = p_artist and b.email_hash = public.email_hash(r.email) and (r.at is null or b.created_at >= r.at))
       and not exists (select 1 from public.kit_removed d where d.artist_id = p_artist and d.email_hash = public.email_hash(r.email) and (r.at is null or d.removed_at >= r.at))
    on conflict (artist_id, email) do nothing;
    get diagnostics v_added = row_count;

    update public.fan_contacts c set name = r.name from kit_rows r
     where c.artist_id = p_artist and c.email = r.email and c.name is null and r.name is not null;
  elsif p_kind = 'cancelled' then
    -- Not if they joined here after that. Being on an uploaded list isn't joining.
    -- With no date from Kit, they left, unless they left and joined again here.
    update public.fan_contacts c set unsubscribed_at = now()
      from kit_rows r
     where c.artist_id = p_artist and c.email = r.email and c.unsubscribed_at is null
       and (r.at > c.last_joined_at or (c.source = 'import' and c.last_joined_at <= c.created_at) or (r.at is null and c.opted_in_at <= c.created_at));
    get diagnostics v_left = row_count;
  elsif p_kind = 'complained' then
    -- Kit doesn't say when. A fan who left and joined again since has a later
    -- opted_in_at, and stays.
    update public.fan_contacts c set unsubscribed_at = now(), email_status = 'complained'
      from kit_rows r
     where c.artist_id = p_artist and c.email = r.email and c.unsubscribed_at is null and c.opted_in_at <= c.created_at;
    get diagnostics v_left = row_count;
  else
    raise exception 'unknown kind' using errcode = 'P0001';
  end if;
  drop table kit_rows;
  perform set_config('app.from_kit', '', true);
  return jsonb_build_object('added', v_added, 'back', v_back, 'left', v_left);
end $$;

revoke execute on function public.kit_start(uuid, boolean, bigint[]) from public, anon, authenticated;
revoke execute on function public.kit_claim() from public, anon, authenticated;
revoke execute on function public.kit_jobs_take(uuid, integer) from public, anon, authenticated;
revoke execute on function public.kit_job_done(uuid, bigint) from public, anon, authenticated;
revoke execute on function public.kit_take(uuid, text, jsonb) from public, anon, authenticated;
grant execute on function public.kit_start(uuid, boolean, bigint[]) to service_role;
grant execute on function public.kit_claim() to service_role;
grant execute on function public.kit_jobs_take(uuid, integer) to service_role;
grant execute on function public.kit_job_done(uuid, bigint) to service_role;
grant execute on function public.kit_take(uuid, text, jsonb) to service_role;
