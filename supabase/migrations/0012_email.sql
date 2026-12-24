-- 0012: fan emails, sent by the builder (docs/EMAIL.md).
-- Adds tables and functions, and changes nothing that's live: until Resend is
-- set up on the server, no email is queued or sent.
-- Rules:
--   * RLS on. Artists read their own rows. They write only their own drafts;
--     everything else goes through the functions below.
--   * Only the server (service role) can claim, send or record a delivery.
--   * Unsubscribed fans, dead addresses and fans who pressed "spam" are left
--     out twice: when an email is queued, and again just before it's sent.
--   * One artist's bad results stop that artist only (email_event).

alter table public.fan_contacts
  add column email_status text not null default 'ok' check (email_status in ('ok', 'bounced', 'complained'));

-- Who an artist's emails come from, and whether their sending is paused.
create table public.email_accounts (
  artist_id uuid primary key references auth.users (id) on delete cascade,
  from_name text not null check (char_length(from_name) between 1 and 60 and from_name !~ '[<>"\r\n]'),
  reply_to text not null check (reply_to = lower(reply_to) and reply_to ~ '^[^@\s<>",;]+@[^@\s<>",;]+\.[^@\s<>",;]+$' and char_length(reply_to) <= 254),
  address text not null default '' check (char_length(address) <= 200),
  paused_at timestamptz,
  paused_by text check (paused_by in ('auto', 'admin')),
  pause_reason text check (char_length(pause_reason) <= 500),
  resumed_at timestamptz, -- results before this no longer count against them
  updated_at timestamptz not null default now()
);
alter table public.email_accounts enable row level security;
create policy email_accounts_own_select on public.email_accounts for select to authenticated using (artist_id = (select auth.uid()));
revoke all on public.email_accounts from anon, authenticated;
grant select on public.email_accounts to authenticated;

create function public.save_email_account(p_from_name text, p_reply_to text, p_address text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'signed out' using errcode = '42501'; end if;
  insert into public.email_accounts as a (artist_id, from_name, reply_to, address)
  values (auth.uid(), btrim(p_from_name), lower(btrim(p_reply_to)), btrim(coalesce(p_address, '')))
  on conflict (artist_id) do update set
    from_name = excluded.from_name, reply_to = excluded.reply_to, address = excluded.address, updated_at = now();
end $$;
revoke execute on function public.save_email_account(text, text, text) from public, anon;
grant execute on function public.save_email_account(text, text, text) to authenticated;

-- An email an artist writes once and sends to many fans.
create table public.emails (
  id uuid primary key default gen_random_uuid(),
  artist_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  subject text not null default '' check (char_length(subject) <= 150),
  body text not null default '' check (char_length(body) <= 20000),
  button_label text not null default '' check (char_length(button_label) <= 40),
  button_url text not null default '' check (button_url = '' or (button_url ~* '^https?://' and char_length(button_url) <= 2000)),
  city text not null default '' check (char_length(city) <= 80), -- '' = everyone
  status text not null default 'draft' check (status in ('draft', 'sending', 'sent', 'stopped')),
  total integer not null default 0,
  sent_at timestamptz,
  finished_at timestamptz,
  next_batch_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index emails_artist_idx on public.emails (artist_id, created_at desc);
create index emails_sending_idx on public.emails (next_batch_at) where status = 'sending';
alter table public.emails enable row level security;
-- Once an email is sent its words can't change, so the record is what fans got.
create policy emails_own_select on public.emails for select to authenticated using (artist_id = (select auth.uid()));
create policy emails_own_insert on public.emails for insert to authenticated with check (artist_id = (select auth.uid()) and status = 'draft');
create policy emails_own_update on public.emails for update to authenticated
  using (artist_id = (select auth.uid()) and status = 'draft') with check (artist_id = (select auth.uid()) and status = 'draft');
create policy emails_own_delete on public.emails for delete to authenticated using (artist_id = (select auth.uid()) and status = 'draft');
revoke all on public.emails from anon, authenticated;
grant select, delete on public.emails to authenticated;
grant insert (subject, body, button_label, button_url, city),
      update (subject, body, button_label, button_url, city, updated_at) on public.emails to authenticated;

-- One row per fan per email. The address isn't copied here: it's read from the
-- fan when sending, so removing a fan removes their address everywhere.
create table public.email_messages (
  id uuid primary key default gen_random_uuid(),
  artist_id uuid not null references auth.users (id) on delete cascade,
  email_id uuid references public.emails (id) on delete cascade, -- null = a welcome email
  fan_id uuid references public.fan_contacts (id) on delete set null,
  kind text not null check (kind in ('welcome', 'broadcast')),
  -- A welcome email's own words, as sent. A broadcast's are on its emails row.
  subject text check (char_length(subject) <= 150),
  body text check (char_length(body) <= 20000),
  button_label text check (char_length(button_label) <= 40),
  button_url text check (char_length(button_url) <= 2000),
  status text not null default 'queued'
    check (status in ('queued', 'sending', 'sent', 'delivered', 'bounced', 'complained', 'failed', 'skipped')),
  batch uuid,
  claimed_at timestamptz,
  first_claimed_at timestamptz,
  provider_id text,
  error text,
  sent_at timestamptz,
  unsubscribed_at timestamptz, -- this was the last email they got before leaving
  created_at timestamptz not null default now(),
  unique (email_id, fan_id),
  check ((kind = 'broadcast') = (email_id is not null))
);
create index email_messages_waiting_idx on public.email_messages (kind, created_at) where status = 'queued';
create index email_messages_claimed_idx on public.email_messages (claimed_at) where status = 'sending';
create index email_messages_email_idx on public.email_messages (email_id, status);
create index email_messages_artist_idx on public.email_messages (artist_id, sent_at desc);
create index email_messages_fan_idx on public.email_messages (fan_id, created_at desc);
create index email_messages_batch_idx on public.email_messages (batch);
alter table public.email_messages enable row level security;
create policy email_messages_own_select on public.email_messages for select to authenticated using (artist_id = (select auth.uid()));
revoke all on public.email_messages from anon, authenticated;
grant select on public.email_messages to authenticated;

-- ---------- queueing ------------------------------------------------------------

-- send_email: the artist presses Send. p_fans null = everyone. Returns how many.
create function public.send_email(p_email_id uuid, p_fans uuid[]) returns integer
language plpgsql security definer set search_path = '' as $$
declare
  v public.emails;
  v_acc public.email_accounts;
  v_total integer;
begin
  select * into v from public.emails e where e.id = p_email_id and e.artist_id = auth.uid() for update;
  if v.id is null then raise exception 'email not found' using errcode = 'P0002'; end if;
  if v.status <> 'draft' then raise exception 'already sent' using errcode = 'P0001'; end if;
  if btrim(v.subject) = '' or btrim(v.body) = '' then raise exception 'empty email' using errcode = 'P0001'; end if;
  select * into v_acc from public.email_accounts a where a.artist_id = v.artist_id;
  if v_acc.artist_id is null then raise exception 'no sender' using errcode = 'P0001'; end if;
  if v_acc.paused_at is not null then raise exception 'sending paused' using errcode = 'P0001'; end if;

  insert into public.email_messages (artist_id, email_id, fan_id, kind)
  select v.artist_id, v.id, c.id, 'broadcast'
    from public.fan_contacts c
   where c.artist_id = v.artist_id and c.unsubscribed_at is null and c.email_status = 'ok'
     and (p_fans is null or c.id = any (p_fans));
  get diagnostics v_total = row_count;
  if v_total = 0 then raise exception 'nobody to send to' using errcode = 'P0001'; end if;

  update public.emails set status = 'sending', total = v_total, sent_at = now(), next_batch_at = now(), updated_at = now() where id = v.id;
  return v_total;
end $$;
revoke execute on function public.send_email(uuid, uuid[]) from public, anon;
grant execute on function public.send_email(uuid, uuid[]) to authenticated;

-- stop_email: whatever hasn't gone yet stays unsent.
create function public.stop_email(p_email_id uuid) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  update public.emails set status = 'stopped', finished_at = now()
   where id = p_email_id and artist_id = auth.uid() and status = 'sending';
  if not found then return false; end if;
  update public.email_messages set status = 'skipped', error = 'stopped' where email_id = p_email_id and status = 'queued';
  return true;
end $$;
revoke execute on function public.stop_email(uuid) from public, anon;
grant execute on function public.stop_email(uuid) to authenticated;

-- email_welcome: a fan just joined. False = nothing to send (the artist hasn't
-- set up their sender, or is paused, or this fan just had one). The limits stop
-- anyone using a form to flood somebody else's inbox.
create function public.email_welcome(p_token uuid, p_subject text, p_body text, p_button_label text, p_button_url text) returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  v_fan public.fan_contacts;
begin
  select * into v_fan from public.fan_contacts c where c.unsubscribe_token = p_token for update;
  if v_fan.id is null or v_fan.unsubscribed_at is not null or v_fan.email_status <> 'ok' then return false; end if;
  if not exists (select 1 from public.email_accounts a where a.artist_id = v_fan.artist_id and a.paused_at is null) then return false; end if;
  if exists (
    select 1 from public.email_messages m
     where m.fan_id = v_fan.id and m.kind = 'welcome' and m.created_at > now() - interval '1 hour'
       and m.button_url is not distinct from nullif(p_button_url, '') and m.subject = p_subject
  ) then return false; end if;
  if (
    select count(*) from public.email_messages m
      join public.fan_contacts c on c.id = m.fan_id
     where c.email = v_fan.email and m.kind = 'welcome' and m.created_at > now() - interval '1 day'
  ) >= 5 then return false; end if;
  insert into public.email_messages (artist_id, fan_id, kind, subject, body, button_label, button_url)
  values (v_fan.artist_id, v_fan.id, 'welcome', p_subject, p_body, nullif(p_button_label, ''), nullif(p_button_url, ''));
  return true;
end $$;
revoke execute on function public.email_welcome(uuid, text, text, text, text) from public, anon, authenticated;
grant execute on function public.email_welcome(uuid, text, text, text, text) to service_role;

-- ---------- sending (server only) -------------------------------------------------

-- email_claim: the next batch to send, at most 100, or null when there's
-- nothing to do right now. Two servers asking at once never get the same fan.
--   1. A batch that was cut off part-way comes back with the same batch id, so
--      Resend knows it and never sends it twice (it remembers for 24 hours).
--   2. Welcome emails go before everything else: the fan is waiting.
--   3. An email to many fans goes out in growing steps, 4 minutes apart, so a
--      bad list shows up after 100 emails and not after 5,000.
create function public.email_claim() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_batch uuid;
  v_email public.emails;
  v_done integer;
  v_step integer;
  v_got integer := 0;
begin
  update public.email_messages set status = 'failed', error = 'gave up'
   where status = 'sending' and first_claimed_at < now() - interval '20 hours';

  select m.batch into v_batch from public.email_messages m
   where m.status = 'sending' and m.claimed_at < now() - interval '10 minutes'
   order by m.claimed_at limit 1 for update skip locked;
  if v_batch is not null then
    update public.email_messages set claimed_at = now() where batch = v_batch and status = 'sending';
    get diagnostics v_got = row_count;
  end if;

  if v_got = 0 then
    v_batch := gen_random_uuid();
    update public.email_messages m set status = 'skipped', error = 'fan left'
     where m.status = 'queued' and m.kind = 'welcome' and (
       m.created_at < now() - interval '2 days'
       or not exists (select 1 from public.fan_contacts c where c.id = m.fan_id and c.unsubscribed_at is null and c.email_status = 'ok'));
    update public.email_messages set status = 'sending', batch = v_batch, claimed_at = now(), first_claimed_at = now()
     where id in (
       select m.id from public.email_messages m
         join public.email_accounts a on a.artist_id = m.artist_id and a.paused_at is null
        where m.status = 'queued' and m.kind = 'welcome'
        order by m.created_at limit 100 for update of m skip locked);
    get diagnostics v_got = row_count;
  end if;

  while v_got = 0 loop
    v_email := null;
    select e.* into v_email from public.emails e
      join public.email_accounts a on a.artist_id = e.artist_id and a.paused_at is null
     where e.status = 'sending' and e.next_batch_at <= now()
     order by e.next_batch_at limit 1 for update of e skip locked;
    exit when v_email.id is null;

    update public.email_messages m set status = 'skipped', error = 'fan left'
     where m.email_id = v_email.id and m.status = 'queued'
       and not exists (select 1 from public.fan_contacts c where c.id = m.fan_id and c.unsubscribed_at is null and c.email_status = 'ok');
    select count(*) into v_done from public.email_messages m where m.email_id = v_email.id and m.status not in ('queued', 'skipped');
    v_step := case when v_done < 100 then 100 when v_done < 500 then 500 when v_done < 1500 then 1500 else (v_done / 1500 + 1) * 1500 end;

    update public.email_messages set status = 'sending', batch = v_batch, claimed_at = now(), first_claimed_at = now()
     where id in (
       select m.id from public.email_messages m where m.email_id = v_email.id and m.status = 'queued'
        order by m.id limit least(100, v_step - v_done) for update skip locked);
    get diagnostics v_got = row_count;

    if v_got = 0 then
      -- Nothing left to hand out. Done, unless a batch is still on its way.
      update public.emails e
         set status = case when s.busy then e.status else 'sent' end,
             finished_at = case when s.busy then null else now() end,
             next_batch_at = now() + interval '4 minutes'
        from (select exists (select 1 from public.email_messages m where m.email_id = v_email.id and m.status in ('queued', 'sending')) as busy) s
       where e.id = v_email.id;
    else
      update public.emails set next_batch_at = case when v_done + v_got >= v_step then now() + interval '4 minutes' else now() end where id = v_email.id;
    end if;
  end loop;

  if v_got = 0 then return null; end if;
  return jsonb_build_object('batch', v_batch, 'messages', (
    select jsonb_agg(jsonb_build_object(
             'id', m.id, 'kind', m.kind, 'to', c.email, 'name', c.name, 'token', c.unsubscribe_token,
             'from_name', a.from_name, 'reply_to', a.reply_to, 'address', a.address,
             'subject', coalesce(e.subject, m.subject), 'body', coalesce(e.body, m.body),
             'button_label', coalesce(e.button_label, m.button_label, ''), 'button_url', coalesce(e.button_url, m.button_url, '')
           ) order by m.id)
      from public.email_messages m
      join public.fan_contacts c on c.id = m.fan_id
      join public.email_accounts a on a.artist_id = m.artist_id
      left join public.emails e on e.id = m.email_id
     where m.batch = v_batch and m.status = 'sending'));
end $$;
revoke execute on function public.email_claim() from public, anon, authenticated;
grant execute on function public.email_claim() to service_role;

-- email_sent: what became of a batch: [{id, provider}] or [{id, error}].
-- A delivery report can arrive first, so a later status is never undone.
create function public.email_sent(p_results jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_emails uuid[];
begin
  with r as (select (x->>'id')::uuid as id, x->>'provider' as provider, left(x->>'error', 300) as error from jsonb_array_elements(p_results) x),
  done as (
    update public.email_messages m
       set status = case when m.status <> 'sending' then m.status when r.error is null then 'sent' else 'failed' end,
           provider_id = coalesce(m.provider_id, r.provider),
           error = coalesce(m.error, r.error),
           sent_at = case when r.error is null then coalesce(m.sent_at, now()) else m.sent_at end
      from r where m.id = r.id
    returning m.email_id)
  select array_agg(distinct email_id) into v_emails from done where email_id is not null;

  update public.emails e set status = 'sent', finished_at = now()
   where e.id = any (v_emails) and e.status = 'sending'
     and not exists (select 1 from public.email_messages m where m.email_id = e.id and m.status in ('queued', 'sending'));
end $$;
revoke execute on function public.email_sent(jsonb) from public, anon, authenticated;
grant execute on function public.email_sent(jsonb) to service_role;

-- email_release: Resend said "not now" (a daily limit, say), so nothing was
-- sent. Back in the queue they go.
create function public.email_release(p_ids uuid[], p_wait_seconds integer) returns void
language plpgsql security definer set search_path = '' as $$
begin
  update public.emails e set next_batch_at = now() + make_interval(secs => p_wait_seconds)
   where e.status = 'sending' and e.id in (select m.email_id from public.email_messages m where m.id = any (p_ids));
  update public.email_messages m
     set status = case when exists (select 1 from public.emails e where e.id = m.email_id and e.status = 'stopped') then 'skipped' else 'queued' end,
         batch = null, claimed_at = null, first_claimed_at = null
   where m.id = any (p_ids) and m.status = 'sending';
end $$;
revoke execute on function public.email_release(uuid[], integer) from public, anon, authenticated;
grant execute on function public.email_release(uuid[], integer) to service_role;

-- email_event: a delivery report from Resend. A dead address or a spam report
-- means that fan is never emailed again. If an artist's results go bad (over
-- the last 30 days, or since they were last restarted), only they are paused:
--   * 3 or more spam reports, and at least 1 in 1,000 emails; or
--   * 5 or more dead addresses, and more than 4 in 100 emails.
-- Resend's own limits for the whole account are 0.8 in 1,000 and 4 in 100.
-- Returns the artist's id if this report paused them, so the admin is told.
create function public.email_event(p_message uuid, p_type text, p_provider text, p_detail text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v public.email_messages;
  v_sent integer;
  v_bounced integer;
  v_complained integer;
  v_since timestamptz;
  v_reason text;
begin
  if p_type not in ('delivered', 'bounced', 'complained', 'failed', 'suppressed') then return null; end if;
  select * into v from public.email_messages m where m.id = p_message for update;
  if v.id is null then return null; end if;

  update public.email_messages m set
    provider_id = coalesce(m.provider_id, p_provider),
    sent_at = case when p_type in ('failed', 'suppressed') then m.sent_at else coalesce(m.sent_at, now()) end,
    error = case when p_type = 'delivered' then m.error else left(coalesce(p_detail, p_type), 300) end,
    status = case
      when m.status = 'complained' then m.status
      when p_type = 'complained' then 'complained'
      when m.status = 'bounced' then m.status
      when p_type = 'bounced' then 'bounced'
      when m.status = 'delivered' then m.status
      when p_type = 'suppressed' then 'skipped'
      else p_type
    end
   where m.id = v.id;

  if p_type = 'complained' then
    update public.fan_contacts set email_status = 'complained', unsubscribed_at = coalesce(unsubscribed_at, now()) where id = v.fan_id;
  elsif p_type in ('bounced', 'suppressed') then
    update public.fan_contacts set email_status = 'bounced' where id = v.fan_id and email_status = 'ok';
  end if;
  if p_type not in ('bounced', 'complained') then return null; end if;

  select greatest(now() - interval '30 days', coalesce(a.resumed_at, '-infinity')) into v_since
    from public.email_accounts a where a.artist_id = v.artist_id and a.paused_at is null;
  if v_since is null then return null; end if;
  select count(*), count(*) filter (where m.status = 'bounced'), count(*) filter (where m.status = 'complained')
    into v_sent, v_bounced, v_complained
    from public.email_messages m where m.artist_id = v.artist_id and m.sent_at > v_since;
  if v_complained >= 3 and v_complained * 1000 >= v_sent then
    v_reason := format('%s fans marked these emails as spam', v_complained);
  elsif v_bounced >= 5 and v_bounced * 100 > v_sent * 4 then
    v_reason := format('%s of %s addresses don''t exist', v_bounced, v_sent);
  else
    return null;
  end if;
  update public.email_accounts set paused_at = now(), paused_by = 'auto', pause_reason = v_reason
   where artist_id = v.artist_id and paused_at is null;
  return case when found then v.artist_id end;
end $$;
revoke execute on function public.email_event(uuid, text, text, text) from public, anon, authenticated;
grant execute on function public.email_event(uuid, text, text, text) to service_role;

-- ---------- fans leaving and coming back --------------------------------------------

create function public.fan_email_choice() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if old.unsubscribed_at is null and new.unsubscribed_at is not null then
    update public.email_messages set unsubscribed_at = new.unsubscribed_at
     where id = (select m.id from public.email_messages m where m.fan_id = new.id and m.sent_at is not null order by m.created_at desc limit 1);
  elsif old.unsubscribed_at is not null and new.unsubscribed_at is null and new.email_status = 'complained' then
    new.email_status := 'ok'; -- they joined again: a fresh yes
  end if;
  return new;
end $$;
create trigger fan_email_choice before update of unsubscribed_at on public.fan_contacts
  for each row execute function public.fan_email_choice();
revoke execute on function public.fan_email_choice() from public, anon, authenticated;

-- The unsubscribe page says the name the fan sees on the emails.
create or replace function public.fan_unsubscribe(p_token uuid, p_confirm boolean) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v public.fan_contacts;
begin
  if p_confirm then
    update public.fan_contacts c set unsubscribed_at = coalesce(c.unsubscribed_at, now())
     where c.unsubscribe_token = p_token returning * into v;
  else
    select * into v from public.fan_contacts c where c.unsubscribe_token = p_token;
  end if;
  if v.id is null then return null; end if;
  return jsonb_build_object(
    'email', v.email,
    'unsubscribed', v.unsubscribed_at is not null,
    'artist', coalesce(
      (select a.from_name from public.email_accounts a where a.artist_id = v.artist_id),
      (select p.display_name from public.profiles p where p.user_id = v.artist_id))
  );
end $$;

-- ---------- numbers for the artist (RLS: their own) -----------------------------------

create function public.email_stats()
returns table (email_id uuid, waiting bigint, sent bigint, delivered bigint, bounced bigint, complained bigint, unsubscribed bigint, not_sent bigint)
language sql stable security invoker set search_path = '' as $$
  select m.email_id,
         count(*) filter (where m.status in ('queued', 'sending')),
         count(*) filter (where m.status in ('sent', 'delivered', 'bounced', 'complained')),
         count(*) filter (where m.status in ('delivered', 'complained')),
         count(*) filter (where m.status = 'bounced'),
         count(*) filter (where m.status = 'complained'),
         count(*) filter (where m.unsubscribed_at is not null and m.status <> 'complained'),
         count(*) filter (where m.status in ('failed', 'skipped'))
    from public.email_messages m
   where m.artist_id = (select auth.uid())
   group by m.email_id
$$;
revoke execute on function public.email_stats() from public, anon;
grant execute on function public.email_stats() to authenticated;
