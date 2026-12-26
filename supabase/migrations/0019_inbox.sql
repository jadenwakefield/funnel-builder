-- 0019: the Inbox (docs/INBOX.md). Every artist gets one address on the
-- builder's own web address. Their emails come from it, and what fans write back
-- lands in the builder.
-- Adds tables, functions and two triggers. Safe to run before the new code goes
-- online: nothing uses an artist's address until receiving is switched on.
-- Rules:
--   * RLS on. Artists read their own conversations only, and can mark one as
--     read or delete it. Everything else goes through the functions below.
--   * Only the server can add what somebody wrote.
--   * An artist can only answer people who wrote to them first.
--   * An old address keeps working after a change, so no reply is ever lost.
--   * Removing a fan removes their conversation.

create table public.inbox_names (
  name text primary key check (char_length(name) between 2 and 40 and name ~ '^[a-z0-9]+([._-][a-z0-9]+)*$'),
  artist_id uuid not null references auth.users (id) on delete cascade,
  current boolean not null default true,
  created_at timestamptz not null default now()
);
create unique index inbox_names_current_idx on public.inbox_names (artist_id) where current;
create index inbox_names_artist_idx on public.inbox_names (artist_id);
alter table public.inbox_names enable row level security;
create policy inbox_names_own_select on public.inbox_names for select to authenticated using (artist_id = (select auth.uid()));
revoke all on public.inbox_names from anon, authenticated;
grant select on public.inbox_names to authenticated;

-- Names that would look like the builder itself, or that mail systems use.
create function public.inbox_name_reserved(p_name text) returns boolean
language sql immutable set search_path = '' as $$
  select p_name = any (array['abuse', 'account', 'accounts', 'admin', 'administrator', 'billing', 'bounce', 'bounces', 'contact',
    'daemon', 'fan', 'fans', 'feedback', 'hello', 'help', 'hostmaster', 'info', 'legal', 'mail', 'mailer-daemon', 'news',
    'newsletter', 'no-reply', 'noreply', 'notifications', 'official', 'payments', 'postmaster', 'privacy', 'root', 'sales', 'security',
    'spam', 'staff', 'support', 'system', 'team', 'unsubscribe', 'webmaster']);
$$;
revoke execute on function public.inbox_name_reserved(text) from public, anon, authenticated;

-- A new artist's address, made from their name: "Beyoncé" is beyonce@, and the
-- next one is beyonce2@.
create function public.inbox_name_give(p_artist uuid, p_from_name text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_base text := left(regexp_replace(lower(normalize(coalesce(p_from_name, ''), nfd)), '[^a-z0-9]', '', 'g'), 30);
  v_n integer := 1;
begin
  if exists (select 1 from public.inbox_names n where n.artist_id = p_artist) then return; end if;
  if char_length(v_base) < 2 or public.inbox_name_reserved(v_base) then v_base := 'artist' || v_base; end if;
  loop
    insert into public.inbox_names (name, artist_id)
    values (case when v_n = 1 then v_base when v_n < 50 then v_base || v_n else v_base || substr(md5(random()::text), 1, 8) end, p_artist)
    on conflict do nothing;
    exit when found or v_n > 60;
    v_n := v_n + 1;
  end loop;
end $$;
revoke execute on function public.inbox_name_give(uuid, text) from public, anon, authenticated;

create function public.inbox_name_new() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform public.inbox_name_give(new.artist_id, new.from_name);
  return null;
exception when others then
  raise warning 'inbox address not made: %', sqlstate; -- never stops them saving
  return null;
end $$;
revoke execute on function public.inbox_name_new() from public, anon, authenticated;
create trigger inbox_name_new after insert on public.email_accounts for each row execute function public.inbox_name_new();
select public.inbox_name_give(a.artist_id, a.from_name) from public.email_accounts a order by a.updated_at;

-- The artist picks their own. Returns saved, taken, bad or too_many.
create function public.set_inbox_name(p_name text) returns text
language plpgsql security definer set search_path = '' as $$
declare
  v_me uuid := auth.uid();
  v_name text := lower(btrim(p_name));
  v_owner uuid;
begin
  perform 1 from public.email_accounts a where a.artist_id = v_me for update;
  if not found then raise exception 'no sender' using errcode = 'P0001'; end if;
  select n.artist_id into v_owner from public.inbox_names n where n.name = v_name;
  if v_owner is null then
    if v_name is null or char_length(v_name) not between 2 and 40 or v_name !~ '^[a-z0-9]+([._-][a-z0-9]+)*$' then return 'bad'; end if;
    if public.inbox_name_reserved(v_name) then return 'taken'; end if;
    if (select count(*) from public.inbox_names n where n.artist_id = v_me) >= 10 then return 'too_many'; end if;
    insert into public.inbox_names (name, artist_id, current) values (v_name, v_me, false) on conflict do nothing;
    if not found then return 'taken'; end if;
  elsif v_owner <> v_me then
    return 'taken';
  end if;
  update public.inbox_names n set current = false where n.artist_id = v_me and n.current and n.name <> v_name;
  update public.inbox_names n set current = true where n.name = v_name and n.artist_id = v_me;
  return 'saved';
end $$;
revoke execute on function public.set_inbox_name(text) from public, anon;
grant execute on function public.set_inbox_name(text) to authenticated;

-- Whose address each waiting email goes out from.
create function public.inbox_senders(p_messages uuid[]) returns table (id uuid, name text)
language sql stable security definer set search_path = '' as $$
  select m.id, n.name from public.email_messages m
    join public.inbox_names n on n.artist_id = m.artist_id and n.current
   where m.id = any (p_messages);
$$;
revoke execute on function public.inbox_senders(uuid[]) from public, anon, authenticated;
grant execute on function public.inbox_senders(uuid[]) to service_role;

-- ---------- conversations ---------------------------------------------------------

-- One per person per artist.
create table public.inbox_threads (
  id uuid primary key default gen_random_uuid(),
  artist_id uuid not null references auth.users (id) on delete cascade,
  email text not null check (email = lower(email) and char_length(email) <= 254),
  name text check (char_length(name) <= 80),
  subject text not null default '' check (char_length(subject) <= 200),
  snippet text not null default '' check (char_length(snippet) <= 200),
  unread boolean not null default false,
  last_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  unique (artist_id, email)
);
create index inbox_threads_list_idx on public.inbox_threads (artist_id, last_at desc);
create index inbox_threads_unread_idx on public.inbox_threads (artist_id) where unread;
alter table public.inbox_threads enable row level security;
create policy inbox_threads_own_select on public.inbox_threads for select to authenticated using (artist_id = (select auth.uid()));
create policy inbox_threads_own_update on public.inbox_threads for update to authenticated
  using (artist_id = (select auth.uid())) with check (artist_id = (select auth.uid()));
create policy inbox_threads_own_delete on public.inbox_threads for delete to authenticated using (artist_id = (select auth.uid()));
revoke all on public.inbox_threads from anon, authenticated;
grant select, delete, update (unread) on public.inbox_threads to authenticated;

create table public.inbox_messages (
  id uuid primary key default gen_random_uuid(),
  thread_id uuid not null references public.inbox_threads (id) on delete cascade,
  artist_id uuid not null references auth.users (id) on delete cascade,
  direction text not null check (direction in ('in', 'out')),
  status text not null check (status in ('received', 'sending', 'sent')),
  subject text not null default '' check (char_length(subject) <= 200),
  body text not null default '' check (char_length(body) <= 50000),
  files jsonb not null default '[]' check (jsonb_typeof(files) = 'array'), -- [{id, name, type}]
  verified boolean not null default true, -- false: it may not be from who it says
  provider_id text, -- Resend's id for it
  message_id text, -- the email's own id, so an answer joins the same conversation in their mail app
  created_at timestamptz not null default now(),
  unique (artist_id, provider_id)
);
create index inbox_messages_thread_idx on public.inbox_messages (thread_id, created_at desc);
alter table public.inbox_messages enable row level security;
create policy inbox_messages_own_select on public.inbox_messages for select to authenticated using (artist_id = (select auth.uid()));
revoke all on public.inbox_messages from anon, authenticated;
grant select on public.inbox_messages to authenticated;

-- Somebody wrote to an artist. Null: nothing was added (no such address, it's
-- already here, or that person sent 30 in the last hour).
-- "tell" is true when the artist had read everything from them, so ten emails in
-- a row are one alert.
create function public.inbox_receive(p_name text, p_provider text, p_message_id text, p_from text, p_from_name text,
  p_subject text, p_body text, p_snippet text, p_files jsonb, p_verified boolean) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_artist uuid;
  v public.inbox_threads;
  v_snippet text := left(btrim(regexp_replace(coalesce(p_snippet, ''), '\s+', ' ', 'g')), 200); -- what they wrote, without the email under it
begin
  select n.artist_id into v_artist from public.inbox_names n where n.name = lower(p_name);
  if v_artist is null or exists (select 1 from public.inbox_messages m where m.artist_id = v_artist and m.provider_id = p_provider) then return null; end if;

  insert into public.inbox_threads (artist_id, email) values (v_artist, lower(p_from)) on conflict (artist_id, email) do nothing;
  select * into v from public.inbox_threads t where t.artist_id = v_artist and t.email = lower(p_from) for update;
  if (select count(*) from public.inbox_messages m where m.thread_id = v.id and m.direction = 'in' and m.created_at > now() - interval '1 hour') >= 30 then return null; end if;

  insert into public.inbox_messages (thread_id, artist_id, direction, status, subject, body, files, verified, provider_id, message_id)
  values (v.id, v_artist, 'in', 'received', left(coalesce(p_subject, ''), 200), left(coalesce(p_body, ''), 50000), coalesce(p_files, '[]'), coalesce(p_verified, false), p_provider, p_message_id)
  on conflict (artist_id, provider_id) do nothing;
  if not found then return null; end if;
  update public.inbox_threads t
     set unread = true, last_at = now(), subject = left(coalesce(p_subject, ''), 200), snippet = v_snippet,
         name = coalesce(nullif(left(btrim(p_from_name), 80), ''), t.name)
   where t.id = v.id;
  return jsonb_build_object('artist', v_artist, 'thread', v.id, 'tell', not v.unread);
end $$;
revoke execute on function public.inbox_receive(text, text, text, text, text, text, text, text, jsonb, boolean) from public, anon, authenticated;
grant execute on function public.inbox_receive(text, text, text, text, text, text, text, text, jsonb, boolean) to service_role;

-- The artist presses Send. The same id again is the same answer, so a double
-- press can't send two. Returns what's needed to send it, or {"done": true}.
create function public.inbox_answer(p_id uuid, p_thread uuid, p_body text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v public.inbox_threads;
  v_acc public.email_accounts;
  v_old public.inbox_messages;
  v_name text;
begin
  select * into v from public.inbox_threads t where t.id = p_thread and t.artist_id = auth.uid() for update;
  if v.id is null then raise exception 'conversation not found' using errcode = 'P0002'; end if;
  if btrim(coalesce(p_body, '')) = '' or char_length(p_body) > 20000 then raise exception 'empty answer' using errcode = 'P0001'; end if;
  select * into v_acc from public.email_accounts a where a.artist_id = v.artist_id;
  select n.name into v_name from public.inbox_names n where n.artist_id = v.artist_id and n.current;
  if v_acc.artist_id is null or v_name is null then raise exception 'no sender' using errcode = 'P0001'; end if;
  if v_acc.paused_at is not null then raise exception 'sending paused' using errcode = 'P0001'; end if;

  select * into v_old from public.inbox_messages m where m.id = p_id;
  if v_old.id is null then
    insert into public.inbox_messages (id, thread_id, artist_id, direction, status, subject, body)
    values (p_id, v.id, v.artist_id, 'out', 'sending', left(v.subject, 200), p_body);
  elsif v_old.thread_id <> v.id or v_old.direction <> 'out' then
    raise exception 'conversation not found' using errcode = 'P0002';
  elsif v_old.status = 'sent' then
    return '{"done": true}'::jsonb;
  end if;
  return jsonb_build_object('to', v.email, 'subject', v.subject, 'from_name', v_acc.from_name, 'name', v_name,
    'message_id', (select m.message_id from public.inbox_messages m where m.thread_id = v.id and m.direction = 'in' order by m.created_at desc limit 1));
end $$;
revoke execute on function public.inbox_answer(uuid, uuid, text) from public, anon;
grant execute on function public.inbox_answer(uuid, uuid, text) to authenticated;

-- What became of it. One that didn't go is taken back out, and the artist still
-- has their words on screen.
create function public.inbox_answered(p_id uuid, p_ok boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v public.inbox_messages;
begin
  if not p_ok then
    delete from public.inbox_messages m where m.id = p_id and m.direction = 'out' and m.status = 'sending';
    return;
  end if;
  update public.inbox_messages m set status = 'sent', created_at = now() where m.id = p_id and m.direction = 'out' and m.status = 'sending' returning * into v;
  if v.id is null then return; end if;
  update public.inbox_threads t
     set last_at = now(), snippet = left('You: ' || btrim(regexp_replace(v.body, '\s+', ' ', 'g')), 200)
   where t.id = v.thread_id;
end $$;
revoke execute on function public.inbox_answered(uuid, boolean) from public, anon, authenticated;
grant execute on function public.inbox_answered(uuid, boolean) to service_role;

create function public.inbox_fan_removed() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  delete from public.inbox_threads t where t.artist_id = old.artist_id and t.email = lower(old.email);
  return null;
end $$;
revoke execute on function public.inbox_fan_removed() from public, anon, authenticated;
create trigger inbox_fan_removed after delete on public.fan_contacts for each row execute function public.inbox_fan_removed();
