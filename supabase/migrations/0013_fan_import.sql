-- 0013: an artist uploads a list they already have (docs/EMAIL.md).
-- Rules:
--   * The artist comes from the session and must say these people agreed to get
--     their emails. That's saved on each fan as where the consent came from.
--   * Uploading never brings anyone back: a fan who unsubscribed, whose address
--     is dead or who pressed "spam" stays off, even if the artist removed them
--     and uploads them again. For that, removing such a fan leaves a mark: a
--     scrambled copy of the address (SHA-256), never the address itself.
--   * Only the fan can undo it, by joining from a page again.

create table public.fan_blocks (
  artist_id uuid not null references auth.users (id) on delete cascade,
  email_hash text not null check (email_hash ~ '^[0-9a-f]{64}$'),
  created_at timestamptz not null default now(),
  primary key (artist_id, email_hash)
);
alter table public.fan_blocks enable row level security;
revoke all on public.fan_blocks from anon, authenticated; -- the functions below only

create function public.email_hash(p_email text) returns text
language sql immutable set search_path = '' as $$
  select encode(sha256(convert_to(lower(btrim(p_email)), 'UTF8')), 'hex')
$$;
revoke execute on function public.email_hash(text) from public, anon, authenticated;

create function public.fan_remember_leaving() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'DELETE' then
    -- Not while the whole account is being deleted: there's nobody to mark it for.
    if (old.unsubscribed_at is not null or old.email_status <> 'ok') and exists (select 1 from auth.users u where u.id = old.artist_id) then
      insert into public.fan_blocks (artist_id, email_hash) values (old.artist_id, public.email_hash(old.email)) on conflict do nothing;
    end if;
    return old;
  end if;
  if new.source <> 'import' then
    delete from public.fan_blocks b where b.artist_id = new.artist_id and b.email_hash = public.email_hash(new.email);
  end if;
  return new;
end $$;
revoke execute on function public.fan_remember_leaving() from public, anon, authenticated;
create trigger fan_remember_leaving after insert or delete on public.fan_contacts
  for each row execute function public.fan_remember_leaving();

-- fan_import: up to 1,000 people at a time, as [{email, name, city}]. Someone
-- who's already a fan keeps what they told us; only gaps are filled in.
create function public.fan_import(p_rows jsonb, p_agreed boolean) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_artist uuid := auth.uid();
  v_total integer;
  v_added integer;
  v_left integer;
begin
  if v_artist is null then raise exception 'signed out' using errcode = '42501'; end if;
  if p_agreed is distinct from true then raise exception 'not agreed' using errcode = 'P0001'; end if;
  if jsonb_typeof(p_rows) <> 'array' or jsonb_array_length(p_rows) > 1000 then raise exception 'too many rows' using errcode = 'P0001'; end if;

  create temporary table incoming on commit drop as
  select distinct on (email) email, name, city from (
    select lower(btrim(x->>'email')) as email, nullif(left(btrim(x->>'name'), 80), '') as name, nullif(left(btrim(x->>'city'), 80), '') as city
      from jsonb_array_elements(p_rows) x) r
   where email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' and char_length(email) <= 254;
  select count(*) into v_total from incoming;

  select count(*) into v_left from incoming i
   where exists (select 1 from public.fan_blocks b where b.artist_id = v_artist and b.email_hash = public.email_hash(i.email))
      or exists (select 1 from public.fan_contacts c where c.artist_id = v_artist and c.email = i.email and (c.unsubscribed_at is not null or c.email_status <> 'ok'));

  insert into public.fan_contacts (artist_id, email, name, city, source, consent_text)
  select v_artist, i.email, i.name, i.city, 'import',
         'Uploaded by the artist on ' || to_char(now() at time zone 'Australia/Sydney', 'FMDD Mon YYYY') || ', who confirmed they agreed to get these emails.'
    from incoming i
   where not exists (select 1 from public.fan_blocks b where b.artist_id = v_artist and b.email_hash = public.email_hash(i.email))
  on conflict (artist_id, email) do nothing;
  get diagnostics v_added = row_count;

  update public.fan_contacts c set name = coalesce(c.name, i.name), city = coalesce(c.city, i.city)
    from incoming i
   where c.artist_id = v_artist and c.email = i.email and c.unsubscribed_at is null
     and ((c.name is null and i.name is not null) or (c.city is null and i.city is not null));
  drop table incoming;

  return jsonb_build_object('added', v_added, 'left', v_left, 'already', v_total - v_added - v_left);
end $$;
revoke execute on function public.fan_import(jsonb, boolean) from public, anon;
grant execute on function public.fan_import(jsonb, boolean) to authenticated;
