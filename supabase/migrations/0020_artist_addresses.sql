-- 0020: every artist's own links (docs/ADDRESSES.md).
--   * Each artist has a link name: {shared address}/{link name}/{funnel}. Two
--     artists can both have a funnel called "midnight".
--   * An artist can connect a web address of their own: fans.example.com/{funnel}.
--   * Funnels made before this keep the links they have, on the first artist's
--     site ("on_site"). New artists never appear there.
-- Adds tables and functions. The old code keeps working on this database, so it's
-- safe to run before the new code goes online.
-- Rules:
--   * RLS on. Artists read their own rows only, and change them only through the
--     functions below.
--   * A link name somebody has used stays theirs, so an old link never opens
--     another artist's page.
--   * A web address is connected only by the server, once its DNS record carries
--     that artist's own code. Typing in somebody else's address does nothing.

-- ---------- tables ----------------------------------------------------------------------

create table public.artist_links (
  artist_id uuid primary key references auth.users (id) on delete cascade,
  on_site boolean not null default false,
  -- Goes in their DNS record, so it proves the address is theirs.
  domain_code text not null unique default substr(replace(gen_random_uuid()::text, '-', ''), 1, 12),
  created_at timestamptz not null default now()
);
alter table public.artist_links enable row level security;
create policy artist_links_own_select on public.artist_links for select to authenticated using (artist_id = (select auth.uid()));
revoke all on public.artist_links from anon, authenticated;
grant select on public.artist_links to authenticated;

create table public.artist_handles (
  handle text primary key check (char_length(handle) between 2 and 40 and handle ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  artist_id uuid not null references auth.users (id) on delete cascade,
  current boolean not null default true,
  created_at timestamptz not null default now()
);
create unique index artist_handles_current_idx on public.artist_handles (artist_id) where current;
create index artist_handles_artist_idx on public.artist_handles (artist_id);
alter table public.artist_handles enable row level security;
create policy artist_handles_own_select on public.artist_handles for select to authenticated using (artist_id = (select auth.uid()));
revoke all on public.artist_handles from anon, authenticated;
grant select on public.artist_handles to authenticated;

create table public.artist_domains (
  artist_id uuid primary key references auth.users (id) on delete cascade,
  host text not null check (char_length(host) <= 200 and host ~ '^([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.){2,}[a-z0-9-]{2,63}$'),
  connected_at timestamptz,               -- null until its DNS record has been seen
  working boolean not null default false, -- links use it only while this is true
  misses integer not null default 0,      -- checks in a row that didn't find the record
  checked_at timestamptz,
  created_at timestamptz not null default now()
);
create unique index artist_domains_host_idx on public.artist_domains (host) where connected_at is not null;
alter table public.artist_domains enable row level security;
create policy artist_domains_own_select on public.artist_domains for select to authenticated using (artist_id = (select auth.uid()));
revoke all on public.artist_domains from anon, authenticated;
grant select on public.artist_domains to authenticated;

-- ---------- link names --------------------------------------------------------------------

-- Names that would look like the builder itself, or that it needs.
create function public.handle_reserved(p_handle text) returns boolean
language sql immutable set search_path = '' as $$
  select p_handle = any (array['a', 'about', 'account', 'accounts', 'admin', 'analytics', 'api', 'app', 'artist', 'artists', 'assets',
    'auth', 'billing', 'blog', 'connect', 'connections', 'contact', 'dashboard', 'edit', 'emails', 'events', 'fans', 'favicon', 'funnels',
    'help', 'home', 'inbox', 'index', 'legal', 'login', 'logout', 'mail', 'media', 'new', 'news', 'official', 'offers', 'parties',
    'payments', 'press', 'pricing', 'privacy', 'privacy-policy', 'robots', 'security', 'settings', 'signin', 'signup', 'sitemap', 'staff',
    'static', 'status', 'support', 'surveys', 'system', 'team', 'terms', 'terms-of-service', 'unlock', 'unlocks', 'unsubscribe', 'www']);
$$;
revoke execute on function public.handle_reserved(text) from public, anon, authenticated;

-- Makes an artist's row and first link name, if they have none: "Beyoncé
-- Knowles" is beyonce-knowles, and the next one is beyonce-knowles-2.
create function public.links_give(p_artist uuid, p_name text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_base text;
  v_n integer := 1;
begin
  insert into public.artist_links (artist_id) values (p_artist) on conflict do nothing;
  -- One at a time per artist, so two tabs can't make two names.
  perform 1 from public.artist_links l where l.artist_id = p_artist for update;
  if exists (select 1 from public.artist_handles h where h.artist_id = p_artist) then return; end if;
  v_base := coalesce(nullif(btrim(p_name), ''),
    (select a.from_name from public.email_accounts a where a.artist_id = p_artist),
    (select p.display_name from public.profiles p where p.user_id = p_artist), '');
  v_base := regexp_replace(lower(normalize(v_base, nfd)), '[\u0300-\u036f''’]', '', 'g');
  v_base := translate(replace(replace(replace(replace(v_base, 'æ', 'ae'), 'œ', 'oe'), 'ß', 'ss'), 'þ', 'th'), 'ðđøłı', 'ddoli');
  v_base := btrim(left(btrim(regexp_replace(v_base, '[^a-z0-9]+', '-', 'g'), '-'), 30), '-');
  if v_base = '' then
    v_base := 'artist-' || substr(md5(random()::text), 1, 6);
  elsif char_length(v_base) < 2 or public.handle_reserved(v_base) then
    v_base := v_base || '-music';
  end if;
  loop
    insert into public.artist_handles (handle, artist_id)
    values (case when v_n = 1 then v_base when v_n < 50 then v_base || '-' || v_n else v_base || '-' || substr(md5(random()::text), 1, 8) end, p_artist)
    on conflict do nothing;
    exit when found or v_n > 60;
    v_n := v_n + 1;
  end loop;
end $$;
revoke execute on function public.links_give(uuid, text) from public, anon, authenticated;

-- The artist picks their own. Returns saved, taken, bad or too_many.
create function public.set_handle(p_handle text) returns text
language plpgsql security definer set search_path = '' as $$
declare
  v_me uuid := auth.uid();
  v_handle text := lower(btrim(p_handle));
  v_owner uuid;
begin
  if v_me is null then raise exception 'signed out' using errcode = '42501'; end if;
  perform public.links_give(v_me, null);
  perform 1 from public.artist_links l where l.artist_id = v_me for update;
  select h.artist_id into v_owner from public.artist_handles h where h.handle = v_handle;
  if v_owner is null then
    if v_handle is null or char_length(v_handle) not between 2 and 40 or v_handle !~ '^[a-z0-9]+(-[a-z0-9]+)*$' then return 'bad'; end if;
    if public.handle_reserved(v_handle) then return 'taken'; end if;
    if (select count(*) from public.artist_handles h where h.artist_id = v_me) >= 10 then return 'too_many'; end if;
    insert into public.artist_handles (handle, artist_id, current) values (v_handle, v_me, false) on conflict do nothing;
    if not found then return 'taken'; end if;
  elsif v_owner <> v_me then
    return 'taken';
  end if;
  update public.artist_handles h set current = false where h.artist_id = v_me and h.current and h.handle <> v_handle;
  update public.artist_handles h set current = true where h.handle = v_handle and h.artist_id = v_me;
  return 'saved';
end $$;
revoke execute on function public.set_handle(text) from public, anon;
grant execute on function public.set_handle(text) to authenticated;

-- ---------- funnels: one of each address per artist -----------------------------------------

-- Everyone who already has a funnel keeps the links they've shared.
insert into public.artist_links (artist_id, on_site) select distinct f.artist_id, true from public.funnels f;
select public.links_give(l.artist_id, null) from public.artist_links l order by l.artist_id;

alter table public.funnels add column on_site boolean not null default false;
update public.funnels set on_site = true;
alter table public.funnels drop constraint funnels_slug_key;
create unique index funnels_artist_slug_idx on public.funnels (artist_id, slug);
create unique index funnels_site_slug_idx on public.funnels (slug) where on_site;

-- on_site always follows the artist, whatever was sent.
create function public.funnel_links() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' then perform public.links_give(new.artist_id, null); end if;
  new.on_site := coalesce((select l.on_site from public.artist_links l where l.artist_id = new.artist_id), false);
  return new;
end $$;
revoke execute on function public.funnel_links() from public, anon, authenticated;
create trigger funnel_links before insert or update on public.funnels for each row execute function public.funnel_links();

-- The code online before this one finds a funnel by its address alone. It stays
-- right for every funnel made before this, and new code doesn't use it.
create or replace function public.get_published_funnel(p_slug text) returns jsonb
language sql stable security definer set search_path = '' as $$
  select public.strip_private(f.published)
    from public.funnels f
   where f.slug = p_slug and f.status = 'published' and f.published is not null
   order by f.on_site desc, f.created_at
   limit 1
$$;

-- ---------- where an artist's pages are ------------------------------------------------------

create function public.address_of(p_artist uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'handle', (select h.handle from public.artist_handles h where h.artist_id = p_artist and h.current),
    'host', (select d.host from public.artist_domains d where d.artist_id = p_artist and d.connected_at is not null and d.working),
    'site', coalesce((select l.on_site from public.artist_links l where l.artist_id = p_artist), false))
$$;
revoke execute on function public.address_of(uuid) from public, anon, authenticated;

create function public.artist_at(p_handle text, p_host text) returns uuid
language sql stable security definer set search_path = '' as $$
  select case when p_host is not null
    then (select d.artist_id from public.artist_domains d where d.host = p_host and d.connected_at is not null)
    else (select h.artist_id from public.artist_handles h where h.handle = p_handle) end
$$;
revoke execute on function public.artist_at(text, text) from public, anon, authenticated;

-- The signed-in artist's. p_name: what to call them, the first time.
create function public.my_address(p_name text default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'signed out' using errcode = '42501'; end if;
  perform public.links_give(auth.uid(), p_name);
  return public.address_of(auth.uid());
end $$;
revoke execute on function public.my_address(text) from public, anon;
grant execute on function public.my_address(text) to authenticated;

-- What visitors read: the published snapshot at an address, private fields
-- taken out, and where that artist's pages are now. With no link name and no
-- host it's the first artist's site. With no p_slug it's their newest funnel.
-- Null: nobody is at that address.
create function public.page_at(p_slug text default null, p_handle text default null, p_host text default null) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_artist uuid;
  v public.funnels;
begin
  if p_handle is null and p_host is null then
    select * into v from public.funnels f where f.slug = p_slug and f.on_site and f.status = 'published' and f.published is not null;
    if v.id is null then return null; end if;
    v_artist := v.artist_id;
  else
    v_artist := public.artist_at(p_handle, p_host);
    if v_artist is null then return null; end if;
    select * into v from public.funnels f
     where f.artist_id = v_artist and (p_slug is null or f.slug = p_slug) and f.status = 'published' and f.published is not null
     order by f.created_at desc limit 1;
  end if;
  return jsonb_build_object('slug', v.slug, 'funnel', public.strip_private(v.published), 'address', public.address_of(v_artist));
end $$;
revoke execute on function public.page_at(text, text, text) from public;
grant execute on function public.page_at(text, text, text) to anon, authenticated;

-- ---------- for the server ---------------------------------------------------------------------

-- Sign-ups and "who is this fan" name the funnel by its id now.
create function public.published_by_id(p_funnel uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select public.strip_private(f.published) from public.funnels f where f.id = p_funnel and f.status = 'published' and f.published is not null
$$;
revoke execute on function public.published_by_id(uuid) from public, anon, authenticated;
grant execute on function public.published_by_id(uuid) to service_role;

create function public.fan_hello_on(p_funnel uuid, p_key uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'name', case when c.unsubscribe_token = p_key then '' else coalesce(c.name, '') end,
    'since', case when c.unsubscribe_token = p_key then null else c.created_at end,
    'surveys', coalesce((select jsonb_agg(a.survey_id) from public.survey_answers a where a.fan_id = c.id), '[]'::jsonb),
    'parties', coalesce((select jsonb_agg(e.event_id) from public.event_fans e where e.fan_id = c.id), '[]'::jsonb))
    from public.funnels f
    join public.fan_contacts c on c.id = public.fan_by_key(f.artist_id, p_key)
   where f.id = p_funnel and f.published is not null
$$;
revoke execute on function public.fan_hello_on(uuid, uuid) from public, anon, authenticated;
grant execute on function public.fan_hello_on(uuid, uuid) to service_role;

-- Whose page a party's visitors go to when we don't know them.
create function public.event_address(p_event uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select public.address_of(e.artist_id) from public.events e where e.id = p_event
$$;
revoke execute on function public.event_address(uuid) from public, anon, authenticated;
grant execute on function public.event_address(uuid) to service_role;

-- The web address each waiting email's artist has connected, so links to it are known.
create function public.message_hosts(p_messages uuid[]) returns table (id uuid, host text)
language sql stable security definer set search_path = '' as $$
  select m.id, d.host from public.email_messages m
    join public.artist_domains d on d.artist_id = m.artist_id and d.connected_at is not null
   where m.id = any (p_messages)
$$;
revoke execute on function public.message_hosts(uuid[]) from public, anon, authenticated;
grant execute on function public.message_hosts(uuid[]) to service_role;

-- For the privacy page: who the artist is and where fans can write to them.
create function public.artist_card(p_handle text default null, p_host text default null) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'name', coalesce(
      (select e.from_name from public.email_accounts e where e.artist_id = a.id),
      (select nullif(btrim(p.display_name), '') from public.profiles p where p.user_id = a.id)),
    'inbox', (select n.name from public.inbox_names n where n.artist_id = a.id and n.current),
    'address', public.address_of(a.id))
    from (select public.artist_at(p_handle, p_host) as id) a where a.id is not null
$$;
revoke execute on function public.artist_card(text, text) from public, anon, authenticated;
grant execute on function public.artist_card(text, text) to service_role;

-- ---------- an artist's own web address -----------------------------------------------------------

-- Notes the one they want. Nothing uses it until the server has seen its record.
create function public.set_domain(p_host text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'signed out' using errcode = '42501'; end if;
  perform public.links_give(auth.uid(), null);
  insert into public.artist_domains as d (artist_id, host) values (auth.uid(), lower(btrim(p_host)))
  on conflict (artist_id) do update set host = excluded.host, connected_at = null, working = false, misses = 0, checked_at = null, created_at = now()
    where d.host <> excluded.host;
end $$;
revoke execute on function public.set_domain(text) from public, anon;
grant execute on function public.set_domain(text) to authenticated;

create function public.remove_domain() returns void
language sql security definer set search_path = '' as $$
  delete from public.artist_domains d where d.artist_id = auth.uid()
$$;
revoke execute on function public.remove_domain() from public, anon;
grant execute on function public.remove_domain() to authenticated;

-- What the server found (service role only). The record names one artist, so if
-- somebody else had this address connected, it has moved to this one. Links stop
-- using an address after two misses in a row, and start again once it's back.
create function public.domain_checked(p_artist uuid, p_host text, p_ok boolean) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if p_ok then
    delete from public.artist_domains d where d.host = p_host and d.artist_id <> p_artist and d.connected_at is not null
      and exists (select 1 from public.artist_domains m where m.artist_id = p_artist and m.host = p_host);
    update public.artist_domains d set connected_at = coalesce(d.connected_at, now()), working = true, misses = 0, checked_at = now()
     where d.artist_id = p_artist and d.host = p_host;
  else
    update public.artist_domains d set misses = d.misses + 1, working = d.working and d.misses < 1, checked_at = now()
     where d.artist_id = p_artist and d.host = p_host;
  end if;
end $$;
revoke execute on function public.domain_checked(uuid, text, boolean) from public, anon, authenticated;
grant execute on function public.domain_checked(uuid, text, boolean) to service_role;

-- Connected addresses to look at again: every 10 minutes, sooner after a miss.
create function public.domains_due(p_limit integer default 50) returns table (artist_id uuid, host text, code text)
language sql stable security definer set search_path = '' as $$
  select d.artist_id, d.host, l.domain_code from public.artist_domains d
    join public.artist_links l on l.artist_id = d.artist_id
   where d.connected_at is not null
     and (d.checked_at is null or d.checked_at < now() - case when d.misses between 1 and 2 then interval '3 minutes' else interval '10 minutes' end)
   order by d.checked_at nulls first limit p_limit
$$;
revoke execute on function public.domains_due(integer) from public, anon, authenticated;
grant execute on function public.domains_due(integer) to service_role;
