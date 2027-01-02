-- 0025: Side Stage, one private room per artist for the people on their email
-- list (docs/SIDE-STAGE.md). The artist posts words, pictures, songs and polls;
-- everyone talks in the chat; a map shows which towns they're in.
-- Adds tables and functions, and changes nothing that's live. Every room starts
-- shut, until its artist opens it.
-- Rules:
--   * RLS on, and no access at all for anon or signed-in users: only the server
--     (service role) reads or writes here. It works out who's asking first, from
--     the artist's own sign-in or a fan's way in, and passes that here.
--   * Every function takes the artist and checks everything belongs to them.
--   * Fans are people on that artist's list. Off the list, or removed: no way in.
--   * A fan's email is never in anything another fan is sent.
--   * Ways in are kept as scrambled codes, never as they are.

-- ---------- tables ----------------------------------------------------------------------

create table public.rooms (
  artist_id uuid primary key references auth.users (id) on delete cascade,
  name text not null default '' check (char_length(name) <= 30),       -- '' = Side Stage
  welcome text not null default '' check (char_length(welcome) <= 280),
  open boolean not null default false,
  fans_talk boolean not null default true, -- off: only the artist can write
  version bigint not null default 1,       -- goes up with every change, so a page knows when to ask again
  seen_at timestamptz,                     -- when the artist was last in it
  created_at timestamptz not null default now()
);

-- A fan who has come in and picked a name.
create table public.room_fans (
  id uuid primary key default gen_random_uuid(),
  artist_id uuid not null references public.rooms (artist_id) on delete cascade,
  fan_id uuid not null unique references public.fan_contacts (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 30),
  town text check (town ~ '^[a-z]{2}-[a-z0-9-]{1,40}$'), -- only if they put themself on the map (src/lib/room/cities.ts)
  age_ok_at timestamptz not null default now(),          -- when they said they're 16 or over
  joined_at timestamptz not null default now(),
  seen_at timestamptz not null default now(),
  removed_at timestamptz                                  -- the artist removed them
);
create index room_fans_artist_idx on public.room_fans (artist_id, joined_at desc);

-- Ways in. link: emailed, works once. email: a button in an artist's email, works
-- once. session: this browser is in.
create table public.room_keys (
  hash text primary key check (char_length(hash) between 32 and 64),
  kind text not null check (kind in ('link', 'email', 'session')),
  artist_id uuid not null references public.rooms (artist_id) on delete cascade,
  fan_id uuid not null references public.fan_contacts (id) on delete cascade,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  used_at timestamptz
);
create index room_keys_fan_idx on public.room_keys (fan_id, kind, created_at desc);

create table public.room_posts (
  id uuid primary key default gen_random_uuid(),
  artist_id uuid not null references public.rooms (artist_id) on delete cascade,
  place text not null check (place in ('stage', 'chat')),
  parent_id uuid references public.room_posts (id) on delete cascade, -- a reply to something on stage
  member_id uuid references public.room_fans (id) on delete cascade,  -- null = the artist
  body text not null default '' check (char_length(body) <= 2000),
  song_path text unique check (char_length(song_path) <= 200),
  song_title text check (char_length(song_title) between 1 and 80),
  song_seconds integer check (song_seconds between 1 and 7200),
  song_wave text check (song_wave ~ '^[0-9a-z]{64}$'), -- how loud it is along the way, 64 steps, for drawing it
  song_keep boolean not null default false, -- fans can download it
  picture text check (char_length(picture) <= 500),
  poll text[] check (array_length(poll, 1) between 2 and 4),
  pinned_at timestamptz,
  created_at timestamptz not null default now(),
  check (member_id is null or (song_path is null and picture is null and poll is null and pinned_at is null)),
  check ((song_path is null) = (song_title is null)),
  check (parent_id is null or place = 'stage'),
  check (place = 'chat' or parent_id is not null or member_id is null), -- only the artist is on stage
  check (body <> '' or song_path is not null or picture is not null or poll is not null)
);
create index room_posts_place_idx on public.room_posts (artist_id, place, created_at desc) where parent_id is null;
create index room_posts_parent_idx on public.room_posts (parent_id, created_at);
create index room_posts_member_idx on public.room_posts (member_id, created_at desc);

create table public.room_hearts (
  post_id uuid not null references public.room_posts (id) on delete cascade,
  member_id uuid references public.room_fans (id) on delete cascade, -- null = the artist
  created_at timestamptz not null default now(),
  unique nulls not distinct (post_id, member_id)
);
create index room_hearts_member_idx on public.room_hearts (member_id);
create table public.room_votes (
  post_id uuid not null references public.room_posts (id) on delete cascade,
  member_id uuid not null references public.room_fans (id) on delete cascade,
  choice integer not null check (choice between 1 and 4),
  primary key (post_id, member_id)
);
create index room_votes_member_idx on public.room_votes (member_id);
create table public.room_reports (
  post_id uuid not null references public.room_posts (id) on delete cascade,
  member_id uuid not null references public.room_fans (id) on delete cascade,
  created_at timestamptz not null default now(),
  settled_at timestamptz, -- the artist looked and left it up
  primary key (post_id, member_id)
);
create index room_reports_member_idx on public.room_reports (member_id);

do $$ declare t text; begin
  foreach t in array array['rooms', 'room_fans', 'room_keys', 'room_posts', 'room_hearts', 'room_votes', 'room_reports'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
    execute format('grant select, insert, update, delete on public.%I to service_role', t);
  end loop;
end $$;

-- Songs are private files: {artist}/{random}.mp3, played through the server.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('room-songs', 'room-songs', false, 31457280, array['audio/mpeg', 'audio/mp4'])
on conflict (id) do update set public = excluded.public, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

-- ---------- who's asking ------------------------------------------------------------------

-- On this artist's list right now?
create function public.room_on_list(p_artist uuid, p_fan uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.fan_contacts c where c.id = p_fan and c.artist_id = p_artist and c.unsubscribed_at is null)
$$;

-- The room at an address, for its front door: nothing private in it.
create function public.room_at(p_handle text) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('artist_id', h.artist_id, 'handle', now_at.handle, 'name', r.name, 'welcome', r.welcome, 'open', r.open,
    'artist', coalesce((select a.from_name from public.email_accounts a where a.artist_id = h.artist_id), (select p.display_name from public.profiles p where p.user_id = h.artist_id)),
    'theme', (select f.published->'theme' from public.funnels f where f.artist_id = h.artist_id and f.published is not null order by f.published_at desc nulls last limit 1),
    -- Where somebody who isn't on the list can join it.
    'join', (select f.slug from public.funnels f where f.artist_id = h.artist_id and f.status = 'published' and f.published::text like '%"type": "form"%' order by f.published_at desc nulls last limit 1))
    from public.artist_handles h
    join public.artist_handles now_at on now_at.artist_id = h.artist_id and now_at.current
    join public.rooms r on r.artist_id = h.artist_id
   where h.handle = p_handle
$$;

-- This browser's fan. No member: they're in, but haven't picked a name yet.
create function public.room_who(p_artist uuid, p_session text) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('fan', k.fan_id, 'member', m.id, 'name', m.name, 'town', m.town,
      -- What their sign-up said, to start the boxes with. Only ever shown to them.
      'said', jsonb_build_object('name', c.name, 'city', c.city, 'country', c.country))
    from public.room_keys k
    join public.fan_contacts c on c.id = k.fan_id and c.unsubscribed_at is null
    join public.rooms r on r.artist_id = k.artist_id and r.open
    left join public.room_fans m on m.fan_id = k.fan_id
   where k.hash = p_session and k.kind = 'session' and k.artist_id = p_artist and k.expires_at > now() and m.removed_at is null
$$;

-- Ask for a link by email (or p_used: the emailed button was already used, so send
-- them a new one). Hands back where to send it, for the server only. Null: nobody
-- to send to, or they've had enough for now. The page says the same thing either way.
create function public.room_ask(p_artist uuid, p_email text, p_used text, p_hash text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v public.fan_contacts;
begin
  if not exists (select 1 from public.rooms r where r.artist_id = p_artist and r.open) then return null; end if;
  select c.* into v from public.fan_contacts c
   where c.artist_id = p_artist and c.unsubscribed_at is null and c.email_status = 'ok'
     and case when p_used is not null then c.id = (select k.fan_id from public.room_keys k where k.hash = p_used and k.artist_id = p_artist and k.kind in ('link', 'email'))
              else c.email = lower(btrim(p_email)) end
   for update; -- two presses at once count as two
  if v.id is null or exists (select 1 from public.room_fans m where m.fan_id = v.id and m.removed_at is not null) then return null; end if;
  if (select count(*) filter (where k.created_at > now() - interval '45 seconds') > 0 or count(*) >= 6
        from public.room_keys k where k.fan_id = v.id and k.kind = 'link' and k.created_at > now() - interval '1 hour') then return null; end if;
  delete from public.room_keys k where k.fan_id = v.id and k.expires_at < now() - interval '30 days';
  insert into public.room_keys (hash, kind, artist_id, fan_id, expires_at) values (p_hash, 'link', p_artist, v.id, now() + interval '1 hour');
  return jsonb_build_object('email', v.email, 'name', v.name, 'token', v.unsubscribe_token);
end $$;

-- Come in. p_message: the id on a button in one of the artist's emails. Each way in
-- works once, so a forwarded email doesn't let somebody else in as them later.
create function public.room_enter(p_artist uuid, p_hash text, p_message uuid, p_session text) returns text
language plpgsql security definer set search_path = '' as $$
declare
  v_fan uuid;
begin
  if not exists (select 1 from public.rooms r where r.artist_id = p_artist and r.open) then return 'no'; end if;
  if p_message is not null then
    select m.fan_id into v_fan from public.email_messages m
     where m.id = p_message and m.artist_id = p_artist and m.fan_id is not null and m.sent_at > now() - interval '30 days';
    if v_fan is null then return 'no'; end if;
    insert into public.room_keys (hash, kind, artist_id, fan_id, expires_at, used_at)
    values (p_hash, 'email', p_artist, v_fan, now() + interval '30 days', now()) on conflict (hash) do nothing;
    if not found then return 'used'; end if;
  else
    update public.room_keys k set used_at = now()
     where k.hash = p_hash and k.kind = 'link' and k.artist_id = p_artist and k.used_at is null and k.expires_at > now()
     returning k.fan_id into v_fan;
    if v_fan is null then
      return case when exists (select 1 from public.room_keys k where k.hash = p_hash and k.kind = 'link' and k.artist_id = p_artist) then 'used' else 'no' end;
    end if;
  end if;
  if not public.room_on_list(p_artist, v_fan) or exists (select 1 from public.room_fans m where m.fan_id = v_fan and m.removed_at is not null) then return 'no'; end if;
  insert into public.room_keys (hash, kind, artist_id, fan_id, expires_at) values (p_session, 'session', p_artist, v_fan, now() + interval '180 days');
  return 'in';
end $$;

-- ---------- what's in the room --------------------------------------------------------------

-- Every change goes through here first. It holds the room for a moment, so changes
-- happen one at a time and a page can't miss one.
create function public.room_change(p_artist uuid) returns public.rooms
language plpgsql security definer set search_path = '' as $$
declare v public.rooms; begin
  update public.rooms r set version = r.version + 1 where r.artist_id = p_artist returning * into v;
  if v.artist_id is null then raise exception 'no room' using errcode = 'P0002'; end if;
  return v;
end $$;

-- Stops anyone who isn't the artist (null) or a fan who's in.
create function public.room_check(p_artist uuid, p_member uuid) returns void
language plpgsql stable security definer set search_path = '' as $$
begin
  if p_member is null then return; end if;
  if not exists (select 1 from public.room_fans m join public.rooms r on r.artist_id = m.artist_id and r.open
                  where m.id = p_member and m.artist_id = p_artist and m.removed_at is null and public.room_on_list(p_artist, m.fan_id)) then
    raise exception 'not in' using errcode = '42501';
  end if;
end $$;

-- Three fans asked the artist to look at it: other fans don't see it until they have.
create function public.room_hidden(p_post uuid, p_by uuid, p_member uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select p_member is not null and p_by is distinct from p_member
     and (select count(*) from public.room_reports x where x.post_id = p_post and x.settled_at is null) >= 3
$$;

create function public.room_post_json(p public.room_posts, p_member uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_strip_nulls(jsonb_build_object(
    'id', p.id, 'at', p.created_at, 'body', p.body,
    'by', case when p.member_id is not null then (select jsonb_build_object('id', m.id, 'name', m.name, 'town', m.town) from public.room_fans m where m.id = p.member_id) end,
    'mine', p.member_id is not distinct from p_member,
    'song', case when p.song_path is not null then jsonb_build_object('title', p.song_title, 'seconds', p.song_seconds, 'wave', p.song_wave, 'keep', p.song_keep) end,
    'picture', p.picture,
    'pinned', case when p.pinned_at is not null then true end,
    'hearts', (select count(*) from public.room_hearts h where h.post_id = p.id),
    'hearted', exists (select 1 from public.room_hearts h where h.post_id = p.id and h.member_id is not distinct from p_member),
    'loved', case when p.member_id is not null and exists (select 1 from public.room_hearts h where h.post_id = p.id and h.member_id is null) then true end, -- by the artist
    'poll', case when p.poll is not null then (select jsonb_agg(jsonb_build_object('text', o.t, 'votes', (select count(*) from public.room_votes v where v.post_id = p.id and v.choice = o.n)) order by o.n) from unnest(p.poll) with ordinality o(t, n)) end,
    'voted', (select v.choice from public.room_votes v where v.post_id = p.id and v.member_id = p_member),
    -- For the artist only: how many fans asked them to look at it.
    'reports', case when p_member is null then (select nullif(count(*), 0) from public.room_reports x where x.post_id = p.id and x.settled_at is null) end))
$$;

-- A page of posts, newest first, each with its replies (oldest first). p_before: for "Earlier".
create function public.room_page(p_artist uuid, p_member uuid, p_place text, p_before timestamptz) returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(
           case when p_place = 'chat' then public.room_post_json(q.p, p_member)
           else public.room_post_json(q.p, p_member) || jsonb_build_object('replies',
             (select coalesce(jsonb_agg(public.room_post_json(r.p, p_member) order by (r.p).created_at, (r.p).id), '[]')
                from (select x as p from public.room_posts x where x.parent_id = (q.p).id and not public.room_hidden(x.id, x.member_id, p_member) order by x.created_at desc limit 100) r)) end
           order by ((q.p).pinned_at is not null and p_before is null) desc, (q.p).created_at desc, (q.p).id), '[]')
    from (select x as p from public.room_posts x
           where x.artist_id = p_artist and x.place = p_place and x.parent_id is null and not public.room_hidden(x.id, x.member_id, p_member)
             and (p_before is null or (x.created_at < p_before and x.pinned_at is null))
           order by (x.pinned_at is not null and p_before is null) desc, x.created_at desc, x.id
           limit case when p_place = 'chat' then 60 else 12 end) q
$$;

-- Everything a page shows. p_member null = the artist. p_version: what the page has
-- already; with nothing new it gets only who's here.
create function public.room_look(p_artist uuid, p_member uuid, p_version bigint) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v public.rooms;
  v_now jsonb;
begin
  perform public.room_check(p_artist, p_member);
  if p_member is null then
    update public.rooms r set seen_at = now() where r.artist_id = p_artist and (r.seen_at is null or r.seen_at < now() - interval '15 seconds');
  else
    update public.room_fans m set seen_at = now() where m.id = p_member and m.seen_at < now() - interval '15 seconds';
  end if;
  select * into v from public.rooms r where r.artist_id = p_artist;
  if v.artist_id is null then return null; end if;

  select jsonb_build_object('version', v.version, 'artistHere', coalesce(v.seen_at > now() - interval '50 seconds', false),
           'here', count(*) filter (where m.seen_at > now() - interval '50 seconds'),
           'hereIn', coalesce(jsonb_agg(distinct m.town) filter (where m.town is not null and m.seen_at > now() - interval '50 seconds'), '[]'))
    into v_now from public.room_fans m where m.artist_id = p_artist and m.removed_at is null and public.room_on_list(p_artist, m.fan_id);
  if p_version = v.version then return v_now; end if;

  return v_now || jsonb_build_object(
    'room', jsonb_build_object('name', v.name, 'welcome', v.welcome, 'open', v.open, 'fansTalk', v.fans_talk),
    'people', (select count(*) from public.room_fans m where m.artist_id = p_artist and m.removed_at is null and public.room_on_list(p_artist, m.fan_id)),
    'towns', (select coalesce(jsonb_object_agg(t.town, t.n), '{}') from (select m.town, count(*) n from public.room_fans m where m.artist_id = p_artist and m.removed_at is null and m.town is not null and public.room_on_list(p_artist, m.fan_id) group by m.town) t),
    'stage', public.room_page(p_artist, p_member, 'stage', null),
    'chat', public.room_page(p_artist, p_member, 'chat', null));
end $$;

-- "Earlier", checked like everything else.
create function public.room_earlier(p_artist uuid, p_member uuid, p_place text, p_before timestamptz) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform public.room_check(p_artist, p_member);
  return public.room_page(p_artist, p_member, p_place, p_before);
end $$;

-- Come in for the first time, or change their name or town later.
create function public.room_join(p_artist uuid, p_fan uuid, p_name text, p_town text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_id uuid; begin
  perform public.room_change(p_artist);
  if not public.room_on_list(p_artist, p_fan) or not exists (select 1 from public.rooms r where r.artist_id = p_artist and r.open) then raise exception 'not in' using errcode = '42501'; end if;
  insert into public.room_fans as m (artist_id, fan_id, name, town) values (p_artist, p_fan, btrim(p_name), p_town)
  on conflict (fan_id) do update set name = excluded.name, town = excluded.town where m.removed_at is null
  returning m.id into v_id;
  if v_id is null then raise exception 'not in' using errcode = '42501'; end if;
  return v_id;
end $$;

-- p: {place, parent, body} and, from the artist, {song: {path, title, seconds, wave, keep}, picture, poll}.
create function public.room_say(p_artist uuid, p_member uuid, p jsonb) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v public.rooms := public.room_change(p_artist);
  v_id uuid;
  v_place text := p->>'place';
  v_parent uuid := (p->>'parent')::uuid;
  v_body text := btrim(coalesce(p->>'body', ''));
begin
  perform public.room_check(p_artist, p_member);
  if v_parent is not null then
    if not exists (select 1 from public.room_posts x where x.id = v_parent and x.artist_id = p_artist and x.place = 'stage' and x.parent_id is null) then raise exception 'gone' using errcode = 'P0002'; end if;
    v_place := 'stage';
  end if;
  if p_member is not null then
    if not v.fans_talk then raise exception 'quiet' using errcode = 'P0001'; end if;
    if v_place = 'stage' and v_parent is null then raise exception 'not in' using errcode = '42501'; end if;
    if (select count(*) from public.room_posts x where x.member_id = p_member and x.created_at > now() - interval '30 seconds') >= 6 then raise exception 'slow' using errcode = 'P0001'; end if;
    if exists (select 1 from public.room_posts x where x.member_id = p_member and x.created_at > now() - interval '60 seconds' and x.body = v_body and x.parent_id is not distinct from v_parent) then raise exception 'twice' using errcode = 'P0001'; end if;
  end if;
  insert into public.room_posts (artist_id, place, parent_id, member_id, body, song_path, song_title, song_seconds, song_wave, song_keep, picture, poll)
  values (p_artist, v_place, v_parent, p_member, v_body, p->'song'->>'path', p->'song'->>'title', (p->'song'->>'seconds')::integer, p->'song'->>'wave', coalesce((p->'song'->>'keep')::boolean, false), p->>'picture',
          case when jsonb_typeof(p->'poll') = 'array' then array(select jsonb_array_elements_text(p->'poll')) end)
  returning id into v_id;
  return v_id;
end $$;

-- A post they can see, or stop.
create function public.room_post(p_artist uuid, p_member uuid, p_post uuid) returns public.room_posts
language plpgsql stable security definer set search_path = '' as $$
declare v public.room_posts; begin
  perform public.room_check(p_artist, p_member);
  select * into v from public.room_posts x where x.id = p_post and x.artist_id = p_artist and not public.room_hidden(x.id, x.member_id, p_member);
  if v.id is null then raise exception 'gone' using errcode = 'P0002'; end if;
  return v;
end $$;

create function public.room_heart(p_artist uuid, p_member uuid, p_post uuid, p_on boolean) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform public.room_change(p_artist);
  perform public.room_post(p_artist, p_member, p_post);
  if p_on then insert into public.room_hearts (post_id, member_id) values (p_post, p_member) on conflict do nothing;
  else delete from public.room_hearts h where h.post_id = p_post and h.member_id is not distinct from p_member; end if;
end $$;

create function public.room_vote(p_artist uuid, p_member uuid, p_post uuid, p_choice integer) returns void
language plpgsql security definer set search_path = '' as $$
declare v public.room_posts; begin
  perform public.room_change(p_artist);
  v := public.room_post(p_artist, p_member, p_post);
  if p_member is null or v.poll is null or p_choice is null or p_choice not between 1 and array_length(v.poll, 1) then raise exception 'gone' using errcode = 'P0002'; end if;
  insert into public.room_votes (post_id, member_id, choice) values (p_post, p_member, p_choice) on conflict (post_id, member_id) do update set choice = excluded.choice;
end $$;

-- A fan asks the artist to look at something another fan wrote.
create function public.room_report(p_artist uuid, p_member uuid, p_post uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare v public.room_posts; begin
  perform public.room_change(p_artist);
  v := public.room_post(p_artist, p_member, p_post);
  if p_member is null or v.member_id is null or v.member_id = p_member then return; end if;
  insert into public.room_reports (post_id, member_id) values (p_post, p_member) on conflict do nothing;
end $$;

create function public.room_settle(p_artist uuid, p_post uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform public.room_change(p_artist);
  update public.room_reports x set settled_at = now() from public.room_posts y where y.id = x.post_id and y.id = p_post and y.artist_id = p_artist and x.settled_at is null;
end $$;

create function public.room_pin(p_artist uuid, p_post uuid, p_on boolean) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform public.room_change(p_artist);
  update public.room_posts x set pinned_at = null where x.artist_id = p_artist and x.pinned_at is not null; -- one at a time
  if p_on then update public.room_posts x set pinned_at = now() where x.id = p_post and x.artist_id = p_artist and x.place = 'stage' and x.parent_id is null and x.member_id is null; end if;
end $$;

-- Take something down, for good: their own, or anything if it's the artist. Hands
-- back the song file to delete, if it had one.
create function public.room_remove(p_artist uuid, p_member uuid, p_post uuid) returns text
language plpgsql security definer set search_path = '' as $$
declare v public.room_posts; begin
  perform public.room_change(p_artist);
  v := public.room_post(p_artist, p_member, p_post);
  if p_member is not null and v.member_id is distinct from p_member then raise exception 'not in' using errcode = '42501'; end if;
  delete from public.room_posts x where x.id = p_post;
  return v.song_path;
end $$;

-- Remove a fan from the room, with everything they wrote; or let them back in.
create function public.room_put_out(p_artist uuid, p_who uuid, p_out boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare v_fan uuid; begin
  perform public.room_change(p_artist);
  update public.room_fans m set removed_at = case when p_out then now() end, town = case when p_out then null else m.town end
   where m.id = p_who and m.artist_id = p_artist returning m.fan_id into v_fan;
  if v_fan is null then raise exception 'gone' using errcode = 'P0002'; end if;
  if p_out then
    delete from public.room_keys k where k.fan_id = v_fan and k.kind <> 'email';
    delete from public.room_posts x where x.member_id = p_who;
    delete from public.room_hearts h where h.member_id = p_who;
    delete from public.room_votes t where t.member_id = p_who;
  end if;
end $$;

-- A fan goes, and takes everything they wrote with them. They stay on the email list.
create function public.room_leave(p_artist uuid, p_member uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare v_fan uuid; begin
  perform public.room_change(p_artist);
  delete from public.room_fans m where m.id = p_member and m.artist_id = p_artist and m.removed_at is null returning m.fan_id into v_fan;
  delete from public.room_keys k where k.fan_id = v_fan and k.kind = 'session';
end $$;

-- ---------- for the artist ---------------------------------------------------------------------

create function public.room_save(p_artist uuid, p_name text, p_welcome text, p_open boolean, p_fans_talk boolean) returns void
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.rooms as r (artist_id, name, welcome, open, fans_talk) values (p_artist, btrim(p_name), btrim(p_welcome), p_open, p_fans_talk)
  on conflict (artist_id) do update set name = excluded.name, welcome = excluded.welcome, open = excluded.open, fans_talk = excluded.fans_talk, version = r.version + 1;
end $$;

-- Who's in the room. Their email is here because it's the artist's own list.
create function public.room_people(p_artist uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', m.id, 'name', m.name, 'town', m.town, 'email', c.email, 'joined', m.joined_at, 'seen', m.seen_at, 'removed', m.removed_at is not null, 'left', c.unsubscribed_at is not null,
           'wrote', (select count(*) from public.room_posts x where x.member_id = m.id)) order by m.seen_at desc), '[]')
    from (select * from public.room_fans f where f.artist_id = p_artist order by f.seen_at desc limit 1000) m join public.fan_contacts c on c.id = m.fan_id
$$;

-- Where everyone on the list says they live, counted. For the artist's own map only.
create function public.room_list_towns(p_artist uuid) returns table (city text, country text, fans bigint)
language sql stable security definer set search_path = '' as $$
  select lower(btrim(c.city)), c.country, count(*) from public.fan_contacts c
   where c.artist_id = p_artist and c.unsubscribed_at is null and btrim(coalesce(c.city, '')) <> '' group by 1, 2 order by 3 desc limit 1000
$$;

do $$ declare f text; begin
  for f in select p.oid::regprocedure::text from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname like 'room\_%' loop
    execute format('revoke execute on function %s from public, anon, authenticated', f);
    execute format('grant execute on function %s to service_role', f);
  end loop;
end $$;
