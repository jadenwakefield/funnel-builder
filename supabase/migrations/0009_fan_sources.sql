-- 0009: where fans come from, and what they do on the page (docs/PREMIUM.md, 4).
-- Adds to 0006 and changes nothing it already does: track_view with six
-- arguments still works, so the builder can go online before or after this runs.
-- Rules, same as 0006:
--   * RLS on. Artists read their own rows only. Nobody writes directly: the
--     server (service role) calls the functions below.
--   * Privacy: a source is a site's name ("instagram") or the word in the
--     artist's own tagged link. No full address of where the fan was, no IP
--     address, nothing about who they are. "join" says that a random visitor
--     id joined, never which fan it was.

alter table public.funnel_events
  add column source text check (source ~ '^[a-z0-9][a-z0-9 ._-]{0,39}$'),
  add column campaign text check (campaign ~ '^[a-z0-9][a-z0-9 ._-]{0,59}$');
create index funnel_events_visit_idx on public.funnel_events (visit_id);

-- track_view with where they came from.
create function public.track_view(
  p_funnel_id uuid,
  p_step_id uuid,
  p_visitor_id uuid,
  p_visit_id uuid,
  p_view_id uuid,
  p_ip_hash text,
  p_source text,
  p_campaign text
) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  if not public.track_view(p_funnel_id, p_step_id, p_visitor_id, p_visit_id, p_view_id, p_ip_hash) then
    return false;
  end if;
  update public.funnel_events e
     set source = p_source, campaign = p_campaign
   where e.view_id = p_view_id and e.visitor_id = p_visitor_id and e.source is null;
  return true;
end $$;
revoke execute on function public.track_view(uuid, uuid, uuid, uuid, uuid, text, text, text) from public, anon, authenticated;
grant execute on function public.track_view(uuid, uuid, uuid, uuid, uuid, text, text, text) to service_role;

-- What fans do during a page view. Each thing counts once per view.
create table public.funnel_actions (
  view_id uuid not null references public.funnel_events (view_id) on delete cascade,
  type text not null check (type in ('play', 'unlock', 'form', 'join', 'click')),
  block_id text not null default '' check (length(block_id) <= 40),
  label text not null default '' check (length(label) <= 80), -- which button or link was pressed
  artist_id uuid not null references auth.users (id) on delete cascade,
  funnel_id uuid not null references public.funnels (id) on delete cascade,
  visitor_id uuid not null,
  created_at timestamptz not null default now(),
  primary key (view_id, type, block_id, label)
);
create index funnel_actions_artist_idx on public.funnel_actions (artist_id, created_at desc);
create index funnel_actions_funnel_idx on public.funnel_actions (funnel_id, created_at desc);
alter table public.funnel_actions enable row level security;
create policy actions_own_select on public.funnel_actions for select to authenticated using (artist_id = (select auth.uid()));
revoke all on public.funnel_actions from anon, authenticated;
grant select on public.funnel_actions to authenticated;

-- track_action: only on a view from the last 6 hours, and at most 60 a view.
create function public.track_action(p_view_id uuid, p_type text, p_block_id text, p_label text) returns void
language sql security definer set search_path = '' as $$
  insert into public.funnel_actions (view_id, type, block_id, label, artist_id, funnel_id, visitor_id)
  select e.view_id, p_type, coalesce(p_block_id, ''), coalesce(p_label, ''), e.artist_id, e.funnel_id, e.visitor_id
    from public.funnel_events e
   where e.view_id = p_view_id and e.created_at > now() - interval '6 hours'
     and (select count(*) from public.funnel_actions a where a.view_id = p_view_id) < 60
  on conflict do nothing;
$$;
revoke execute on function public.track_action(uuid, text, text, text) from public, anon, authenticated;
grant execute on function public.track_action(uuid, text, text, text) to service_role;

-- The stats page's reads. All run as the artist, so RLS keeps them to their own.

-- People per source and tagged campaign, and how many of them joined (on any
-- page of the same visit, not only the page they landed on). Views from before
-- this update have no source and are left out.
create function public.funnel_sources(p_since timestamptz)
returns table (funnel_id uuid, source text, campaign text, visitors bigint, joined bigint)
language sql stable security invoker set search_path = '' as $$
  with joins as (
    select distinct e.funnel_id, e.visit_id
      from public.funnel_actions a
      join public.funnel_events e on e.view_id = a.view_id
     where a.artist_id = (select auth.uid()) and a.type = 'join'
  )
  select e.funnel_id, e.source, coalesce(e.campaign, ''),
         count(distinct e.visitor_id),
         count(distinct e.visitor_id) filter (where j.visit_id is not null)
    from public.funnel_events e
    left join joins j on j.funnel_id = e.funnel_id and j.visit_id = e.visit_id
   where e.artist_id = (select auth.uid()) and e.source is not null and (p_since is null or e.created_at >= p_since)
   group by 1, 2, 3;
$$;

-- People per action, and per button or link (block_id null = the action's total).
-- 'view' is everyone counted since actions began, so the steps can be compared.
create function public.funnel_action_stats(p_since timestamptz)
returns table (funnel_id uuid, type text, block_id text, label text, visitors bigint)
language sql stable security invoker set search_path = '' as $$
  select a.funnel_id, a.type, a.block_id, a.label, count(distinct a.visitor_id)
    from public.funnel_actions a
   where a.artist_id = (select auth.uid()) and (p_since is null or a.created_at >= p_since)
   group by grouping sets ((a.funnel_id, a.type), (a.funnel_id, a.type, a.block_id, a.label))
  union all
  select e.funnel_id, 'view', null, null, count(distinct e.visitor_id)
    from public.funnel_events e
   where e.artist_id = (select auth.uid()) and e.source is not null and (p_since is null or e.created_at >= p_since)
   group by e.funnel_id;
$$;

-- People per day, in the artist's own time zone. Days with nobody aren't listed.
create function public.funnel_days(p_since timestamptz, p_tz text)
returns table (funnel_id uuid, day date, visitors bigint)
language sql stable security invoker set search_path = '' as $$
  select e.funnel_id, (e.created_at at time zone p_tz)::date, count(distinct e.visitor_id)
    from public.funnel_events e
   where e.artist_id = (select auth.uid()) and (p_since is null or e.created_at >= p_since)
   group by 1, 2;
$$;
revoke execute on function public.funnel_sources(timestamptz) from public, anon;
revoke execute on function public.funnel_action_stats(timestamptz) from public, anon;
revoke execute on function public.funnel_days(timestamptz, text) from public, anon;
grant execute on function public.funnel_sources(timestamptz) to authenticated;
grant execute on function public.funnel_action_stats(timestamptz) to authenticated;
grant execute on function public.funnel_days(timestamptz, text) to authenticated;
