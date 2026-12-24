-- 0010: A/B tests (docs/PREMIUM.md, 6). Needs 0009.
-- The two versions live inside the funnel itself, so there's no new table: a
-- fan seeing one is saved as an action, with the test's id as block_id and the
-- version ('a' or 'b') as label.

alter table public.funnel_actions drop constraint funnel_actions_type_check;
alter table public.funnel_actions add constraint funnel_actions_type_check
  check (type in ('play', 'unlock', 'form', 'join', 'click', 'test'));

-- For each test and version: people who saw it, and how many of them then
-- joined or pressed something. A fan counts for the first version they saw.
-- Runs as the artist, so RLS keeps it to their own.
create function public.funnel_tests(p_funnel_id uuid)
returns table (test_id text, version text, visitors bigint, joined bigint, pressed bigint, first_at timestamptz, last_at timestamptz)
language sql stable security invoker set search_path = '' as $$
  with saw as (
    select distinct on (a.block_id, a.visitor_id) a.block_id, a.visitor_id, a.label, a.created_at
      from public.funnel_actions a
     where a.artist_id = (select auth.uid()) and a.funnel_id = p_funnel_id and a.type = 'test' and a.label in ('a', 'b')
     order by a.block_id, a.visitor_id, a.created_at
  ), did as (
    select s.block_id, s.visitor_id, bool_or(x.type = 'join') as joined, bool_or(x.type = 'click') as pressed
      from saw s
      join public.funnel_actions x on x.funnel_id = p_funnel_id and x.visitor_id = s.visitor_id
                                  and x.type in ('join', 'click') and x.created_at >= s.created_at
     group by 1, 2
  )
  select s.block_id, s.label, count(*), count(*) filter (where d.joined), count(*) filter (where d.pressed), min(s.created_at), max(s.created_at)
    from saw s left join did d on d.block_id = s.block_id and d.visitor_id = s.visitor_id
   group by 1, 2;
$$;
revoke execute on function public.funnel_tests(uuid) from public, anon;
grant execute on function public.funnel_tests(uuid) to authenticated;
