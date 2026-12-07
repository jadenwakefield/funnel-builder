-- 0001: profiles stand-in, funnels, funnel steps, published versions.
-- Rules (docs/SPEC.md section 8):
--   * RLS on every table, in this migration. Owners read and write their own rows.
--   * artist_id always comes from auth.uid() on the server, never from the browser:
--     it defaults to auth.uid() and the policies force it to match.
--   * Visitors never read tables directly. Public pages go through
--     get_published_funnel(), which returns the published snapshot only,
--     with private fields (the gift link) stripped.

-- ---------------------------------------------------------------------------
-- profiles: a stand-in. Artist OS has its own profiles table; on merge these
-- rows map to it by user_id and this table is dropped.
create table public.profiles (
  user_id uuid primary key references auth.users (id) on delete cascade,
  display_name text,
  created_at timestamptz not null default now()
);
alter table public.profiles enable row level security;
create policy profiles_own_select on public.profiles for select using (user_id = auth.uid());
create policy profiles_own_update on public.profiles for update using (user_id = auth.uid()) with check (user_id = auth.uid());

create function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (user_id) values (new.id) on conflict do nothing;
  return new;
end $$;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

-- ---------------------------------------------------------------------------
-- funnels. `published` is the whole live snapshot (name, theme, steps with
-- their blocks), so editing or deleting a draft step never touches the live
-- funnel until the artist presses Publish.
create table public.funnels (
  id uuid primary key default gen_random_uuid(),
  artist_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 120),
  slug text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and char_length(slug) between 2 and 60),
  status text not null default 'draft' check (status in ('draft', 'published', 'archived')),
  theme jsonb not null default '{}'::jsonb,
  settings jsonb not null default '{}'::jsonb,
  published jsonb,
  published_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index funnels_artist_idx on public.funnels (artist_id);
alter table public.funnels enable row level security;
create policy funnels_own_select on public.funnels for select using (artist_id = auth.uid());
create policy funnels_own_insert on public.funnels for insert with check (artist_id = auth.uid());
create policy funnels_own_update on public.funnels for update using (artist_id = auth.uid()) with check (artist_id = auth.uid());
create policy funnels_own_delete on public.funnels for delete using (artist_id = auth.uid());

-- ---------------------------------------------------------------------------
-- funnel_steps: the draft of each step. `draft` holds the block list.
create table public.funnel_steps (
  id uuid primary key default gen_random_uuid(),
  funnel_id uuid not null references public.funnels (id) on delete cascade,
  artist_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  position int not null default 0,
  name text not null check (char_length(name) between 1 and 120),
  slug text not null check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and char_length(slug) between 1 and 60),
  type text not null default 'page' check (type in ('page', 'checkout', 'upsell')),
  draft jsonb not null default '[]'::jsonb check (jsonb_typeof(draft) = 'array'),
  seo jsonb not null default '{}'::jsonb,
  config jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now(),
  unique (funnel_id, slug)
);
create index funnel_steps_funnel_idx on public.funnel_steps (funnel_id, position);
alter table public.funnel_steps enable row level security;
create policy steps_own_select on public.funnel_steps for select using (artist_id = auth.uid());
create policy steps_own_insert on public.funnel_steps for insert with check (
  artist_id = auth.uid() and exists (select 1 from public.funnels f where f.id = funnel_id and f.artist_id = auth.uid())
);
create policy steps_own_update on public.funnel_steps for update using (artist_id = auth.uid()) with check (
  artist_id = auth.uid() and exists (select 1 from public.funnels f where f.id = funnel_id and f.artist_id = auth.uid())
);
create policy steps_own_delete on public.funnel_steps for delete using (artist_id = auth.uid());

-- ---------------------------------------------------------------------------
-- funnel_versions: every publish, kept for restore later.
-- (The spec named this funnel_step_versions; a version is the whole funnel.)
create table public.funnel_versions (
  id uuid primary key default gen_random_uuid(),
  funnel_id uuid not null references public.funnels (id) on delete cascade,
  artist_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  content jsonb not null,
  published_at timestamptz not null default now()
);
create index funnel_versions_funnel_idx on public.funnel_versions (funnel_id, published_at desc);
alter table public.funnel_versions enable row level security;
create policy versions_own_select on public.funnel_versions for select using (artist_id = auth.uid());
-- No insert/update/delete policies: only publish_funnel() writes here.

-- ---------------------------------------------------------------------------
-- save_funnel_draft: saves the editor's whole draft in one transaction.
-- Runs as the caller (security invoker), so RLS applies to every row it touches.
-- p_doc = { name, slug, theme, steps: [{ id, name, slug, type, blocks }] }
create function public.save_funnel_draft(p_funnel_id uuid, p_doc jsonb) returns void
language plpgsql security invoker set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
  v_step jsonb;
  v_pos int := 0;
  v_ids uuid[] := '{}';
begin
  if v_uid is null then raise exception 'not signed in' using errcode = '28000'; end if;
  if jsonb_typeof(p_doc -> 'steps') is distinct from 'array' or jsonb_array_length(p_doc -> 'steps') = 0 then
    raise exception 'a funnel needs at least one step' using errcode = '22023';
  end if;
  if jsonb_array_length(p_doc -> 'steps') > 50 then
    raise exception 'too many steps' using errcode = '22023';
  end if;

  update public.funnels
     set name = p_doc ->> 'name', slug = p_doc ->> 'slug', theme = coalesce(p_doc -> 'theme', '{}'::jsonb), updated_at = now()
   where id = p_funnel_id and artist_id = v_uid;
  if not found then raise exception 'funnel not found' using errcode = 'P0002'; end if;

  for v_step in select * from jsonb_array_elements(p_doc -> 'steps') loop
    v_ids := v_ids || (v_step ->> 'id')::uuid;
  end loop;

  -- Remove steps the artist deleted, then park slugs so renames that swap
  -- two slugs don't trip the unique (funnel_id, slug) constraint.
  delete from public.funnel_steps where funnel_id = p_funnel_id and artist_id = v_uid and id <> all (v_ids);
  update public.funnel_steps set slug = 'tmp-' || replace(id::text, '-', '') where funnel_id = p_funnel_id and artist_id = v_uid;

  for v_step in select * from jsonb_array_elements(p_doc -> 'steps') loop
    insert into public.funnel_steps as s (id, funnel_id, artist_id, position, name, slug, type, draft, updated_at)
    values ((v_step ->> 'id')::uuid, p_funnel_id, v_uid, v_pos, v_step ->> 'name', v_step ->> 'slug',
            coalesce(v_step ->> 'type', 'page'), coalesce(v_step -> 'blocks', '[]'::jsonb), now())
    on conflict (id) do update
      set position = excluded.position, name = excluded.name, slug = excluded.slug,
          type = excluded.type, draft = excluded.draft, updated_at = now()
      where s.artist_id = v_uid and s.funnel_id = p_funnel_id;
    if not found then raise exception 'step belongs to another funnel' using errcode = '42501'; end if;
    v_pos := v_pos + 1;
  end loop;
end $$;
revoke execute on function public.save_funnel_draft(uuid, jsonb) from public, anon;
grant execute on function public.save_funnel_draft(uuid, jsonb) to authenticated;

-- ---------------------------------------------------------------------------
-- publish_funnel: copies the current draft into funnels.published and keeps a version.
-- Security definer only so it can write funnel_versions; it checks ownership itself.
create function public.publish_funnel(p_funnel_id uuid) returns timestamptz
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
  v_f public.funnels;
  v_doc jsonb;
  v_now timestamptz := now();
begin
  select * into v_f from public.funnels where id = p_funnel_id and artist_id = v_uid;
  if v_uid is null or v_f.id is null then raise exception 'funnel not found' using errcode = 'P0002'; end if;

  select jsonb_build_object(
           'id', v_f.id, 'name', v_f.name, 'slug', v_f.slug, 'theme', v_f.theme,
           'steps', coalesce(jsonb_agg(jsonb_build_object(
              'id', s.id, 'name', s.name, 'slug', s.slug, 'type', s.type, 'blocks', s.draft) order by s.position), '[]'::jsonb))
    into v_doc
    from public.funnel_steps s where s.funnel_id = v_f.id;
  if jsonb_array_length(v_doc -> 'steps') = 0 then raise exception 'nothing to publish' using errcode = '22023'; end if;

  update public.funnels set published = v_doc, published_at = v_now, status = 'published', updated_at = v_now
   where id = v_f.id;
  insert into public.funnel_versions (funnel_id, artist_id, content, published_at) values (v_f.id, v_uid, v_doc, v_now);
  return v_now;
end $$;
revoke execute on function public.publish_funnel(uuid) from public, anon;
grant execute on function public.publish_funnel(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- strip_private: removes fields visitors must never see from a block tree.
-- The gift link is sent by email after the fan confirms (version 1c), so it
-- never goes to the page.
create function public.strip_private(p jsonb) returns jsonb
language sql immutable set search_path = '' as $$
  select case jsonb_typeof(p)
    when 'object' then (
      select coalesce(jsonb_object_agg(k, public.strip_private(v)), '{}'::jsonb)
        from jsonb_each(p) as e(k, v) where k <> 'gift'
    )
    when 'array' then (
      select coalesce(jsonb_agg(public.strip_private(v) order by i), '[]'::jsonb)
        from jsonb_array_elements(p) with ordinality as a(v, i)
    )
    else p
  end
$$;
revoke execute on function public.strip_private(jsonb) from public, anon;

-- get_published_funnel: the only way visitors read a funnel. Published
-- snapshot only, private fields stripped. Draft and archived funnels return null.
create function public.get_published_funnel(p_slug text) returns jsonb
language sql stable security definer set search_path = '' as $$
  select public.strip_private(f.published)
    from public.funnels f
   where f.slug = p_slug and f.status = 'published' and f.published is not null
$$;
revoke execute on function public.get_published_funnel(text) from public;
grant execute on function public.get_published_funnel(text) to anon, authenticated;
