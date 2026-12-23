-- 0006: visit analytics for live funnels (SPEC section 8, funnel_events).
-- Numbered 0006 because branch unlock-funnel already uses 0004 and 0005.
-- What is counted: one row per page view on a live funnel page, with the
-- seconds the page was on screen (updated by the page as the fan stays).
-- Rules:
--   * RLS on. Artists read their own events only.
--   * Nobody writes this table directly. The server (service role) calls
--     track_view() and track_time(). The artist comes from the published
--     funnel, never from the browser.
--   * Privacy: the visitor id is a random id the fan's browser makes (no
--     cookie, no account). No IP address is stored. ip_hash is a one-way hash
--     that changes every day, used only to stop floods.
--   * Sign-ups are not stored here: they come from fan_contacts, so nothing
--     is counted twice.

create table public.funnel_events (
  id bigint generated always as identity primary key,
  artist_id uuid not null references auth.users (id) on delete cascade,
  funnel_id uuid not null references public.funnels (id) on delete cascade,
  step_id uuid not null,
  block_id text,                 -- for later event types (clicks, unlocks)
  visitor_id uuid not null,      -- random, kept in the fan's browser
  visit_id uuid not null,        -- one visit: page views with no 30-minute gap
  view_id uuid not null unique,  -- one page view, so time updates find their row
  type text not null default 'view' check (type in ('view')),
  seconds integer not null default 0 check (seconds between 0 and 10800),
  ip_hash text,
  created_at timestamptz not null default now()
);
create index funnel_events_artist_idx on public.funnel_events (artist_id, created_at desc);
create index funnel_events_funnel_idx on public.funnel_events (funnel_id, created_at desc);
create index funnel_events_ip_idx on public.funnel_events (ip_hash, created_at);
alter table public.funnel_events enable row level security;
create policy events_own_select on public.funnel_events for select to authenticated using (artist_id = auth.uid());
-- No insert, update or delete policies: track_view() and track_time() only.

-- track_view: a fan opened a page of a live funnel.
-- Returns false (and saves nothing) if the page isn't live or the
-- connection has sent too many views in the last hour.
create function public.track_view(
  p_funnel_id uuid,
  p_step_id uuid,
  p_visitor_id uuid,
  p_visit_id uuid,
  p_view_id uuid,
  p_ip_hash text
) returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  v_artist uuid;
begin
  select f.artist_id into v_artist
    from public.funnels f
   where f.id = p_funnel_id and f.status = 'published' and f.published is not null
     and f.published->'steps' @> jsonb_build_array(jsonb_build_object('id', p_step_id::text));
  if v_artist is null then return false; end if;

  -- A fan clicking around makes a few views a minute; a flood is something else.
  if p_ip_hash is not null and (
    select count(*) from public.funnel_events e where e.ip_hash = p_ip_hash and e.created_at > now() - interval '1 hour'
  ) >= 300 then
    return false;
  end if;

  insert into public.funnel_events (artist_id, funnel_id, step_id, visitor_id, visit_id, view_id, ip_hash)
  values (v_artist, p_funnel_id, p_step_id, p_visitor_id, p_visit_id, p_view_id, p_ip_hash)
  on conflict (view_id) do nothing;
  return true;
end $$;
revoke execute on function public.track_view(uuid, uuid, uuid, uuid, uuid, text) from public, anon, authenticated;
grant execute on function public.track_view(uuid, uuid, uuid, uuid, uuid, text) to service_role;

-- track_time: how long a page view has been on screen so far. Only goes up,
-- is capped at 3 hours, and only for views made in the last 6 hours.
create function public.track_time(p_view_id uuid, p_seconds integer) returns void
language sql security definer set search_path = '' as $$
  update public.funnel_events e
     set seconds = least(greatest(p_seconds, 0), 10800)
   where e.view_id = p_view_id and e.created_at > now() - interval '6 hours'
     and e.seconds < least(greatest(p_seconds, 0), 10800);
$$;
revoke execute on function public.track_time(uuid, integer) from public, anon, authenticated;
grant execute on function public.track_time(uuid, integer) to service_role;

-- funnel_stats: totals for the signed-in artist since a time (null = all time).
-- One row per funnel and page, plus one row per funnel with step_id null.
-- Runs as the artist, so RLS keeps it to their own events.
create function public.funnel_stats(p_since timestamptz)
returns table (funnel_id uuid, step_id uuid, views bigint, visitors bigint, visits bigint, seconds bigint)
language sql stable security invoker set search_path = '' as $$
  select e.funnel_id, e.step_id, count(*), count(distinct e.visitor_id), count(distinct e.visit_id), coalesce(sum(e.seconds), 0)
    from public.funnel_events e
   where e.artist_id = auth.uid() and (p_since is null or e.created_at >= p_since)
   group by grouping sets ((e.funnel_id, e.step_id), (e.funnel_id));
$$;
revoke execute on function public.funnel_stats(timestamptz) from public, anon;
grant execute on function public.funnel_stats(timestamptz) to authenticated;
