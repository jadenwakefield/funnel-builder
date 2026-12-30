-- 0021: every funnel keeps its own sign-ups.
-- fan_contacts holds one row per fan, with the funnel they joined from last. The
-- stats page counted from that, so a fan of one funnel who joined a second one
-- was taken off the first one's numbers. This remembers each funnel a fan joined.
-- Adds one table and one trigger, and changes nothing that's there. Safe to run
-- before the new code goes online: the code online today doesn't read it.
-- Rules:
--   * RLS on. Artists read their own rows. Only the trigger writes.
--   * A fan counts once per funnel, on the page and day they first joined it.
--   * Counting can never stop a fan from joining.
--   * Removing a fan removes their counts.

-- The id looks spare, but keep it. With (fan_id, funnel_id) as the primary key,
-- Supabase sees a second way from fans to funnels, and the Fans page's
-- "funnels(name)" stops working because it can't tell which one is meant.
create table public.funnel_joins (
  id uuid primary key default gen_random_uuid(),
  fan_id uuid not null references public.fan_contacts (id) on delete cascade,
  funnel_id uuid not null references public.funnels (id) on delete cascade,
  artist_id uuid not null references auth.users (id) on delete cascade,
  step_id uuid,
  joined_at timestamptz not null default now(),
  unique (fan_id, funnel_id)
);
create index funnel_joins_artist_idx on public.funnel_joins (artist_id, joined_at desc);
create index funnel_joins_funnel_idx on public.funnel_joins (funnel_id);
alter table public.funnel_joins enable row level security;
create policy funnel_joins_own_select on public.funnel_joins for select to authenticated using (artist_id = (select auth.uid()));
revoke all on public.funnel_joins from anon, authenticated;
grant select on public.funnel_joins to authenticated;

create function public.funnel_join_count() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.funnel_joins (fan_id, funnel_id, artist_id, step_id, joined_at)
  values (new.id, new.funnel_id, new.artist_id, new.step_id, new.last_joined_at)
  on conflict (fan_id, funnel_id) do nothing;
  return null;
exception when others then
  raise warning 'join not counted: %', sqlstate;
  return null;
end $$;
revoke execute on function public.funnel_join_count() from public, anon, authenticated;
create trigger funnel_join_count after insert or update of funnel_id, last_joined_at on public.fan_contacts
  for each row when (new.funnel_id is not null) execute function public.funnel_join_count();

-- Everyone already on a list, on the only funnel we know for them.
insert into public.funnel_joins (fan_id, funnel_id, artist_id, step_id, joined_at)
select c.id, c.funnel_id, c.artist_id, c.step_id, c.created_at from public.fan_contacts c where c.funnel_id is not null
on conflict do nothing;
