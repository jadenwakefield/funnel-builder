-- 0014: the admin side of fan emails (docs/EMAIL.md): see how much each artist
-- sends, read it, leave them a note, pause them.
-- Rules:
--   * An admin is a row in app_admins, by account id and not by email address,
--     so changing an email address can never make anyone an admin. Nobody can
--     read or write that table from a browser. It's filled in by hand (docs/EMAIL.md).
--   * The server checks app_admins on every admin page and button.
--   * Artists can read the notes left for them, and nothing about anyone else.

create table public.app_admins (
  user_id uuid primary key references auth.users (id) on delete cascade,
  created_at timestamptz not null default now()
);
alter table public.app_admins enable row level security;
revoke all on public.app_admins from anon, authenticated;

create table public.email_feedback (
  id uuid primary key default gen_random_uuid(),
  artist_id uuid not null references auth.users (id) on delete cascade,
  email_id uuid references public.emails (id) on delete cascade, -- null = about their emails in general
  body text not null check (char_length(btrim(body)) between 1 and 2000),
  read_at timestamptz,
  created_at timestamptz not null default now()
);
create index email_feedback_artist_idx on public.email_feedback (artist_id, created_at desc);
create index email_feedback_email_idx on public.email_feedback (email_id);
alter table public.email_feedback enable row level security;
create policy email_feedback_own_select on public.email_feedback for select to authenticated using (artist_id = (select auth.uid()));
revoke all on public.email_feedback from anon, authenticated;
grant select on public.email_feedback to authenticated;

create function public.read_email_feedback(p_id uuid) returns void
language sql security definer set search_path = '' as $$
  update public.email_feedback set read_at = coalesce(read_at, now()) where id = p_id and artist_id = auth.uid()
$$;
revoke execute on function public.read_email_feedback(uuid) from public, anon;
grant execute on function public.read_email_feedback(uuid) to authenticated;

-- Every artist who has set up emails, the ones to look at first on top.
create function public.email_admin_artists()
returns table (artist_id uuid, from_name text, reply_to text, paused_at timestamptz, paused_by text, pause_reason text,
               today bigint, month bigint, last_30 bigint, bounced bigint, complained bigint, unsubscribed bigint, waiting bigint, last_sent_at timestamptz)
language sql stable security definer set search_path = '' as $$
  with d as (select date_trunc('day', now() at time zone 'Australia/Sydney') at time zone 'Australia/Sydney' as day,
                    date_trunc('month', now() at time zone 'Australia/Sydney') at time zone 'Australia/Sydney' as month)
  select a.artist_id, a.from_name, a.reply_to, a.paused_at, a.paused_by, a.pause_reason,
         count(m.id) filter (where m.sent_at >= d.day),
         count(m.id) filter (where m.sent_at >= d.month),
         count(m.id) filter (where m.sent_at >= now() - interval '30 days'),
         count(m.id) filter (where m.status = 'bounced' and m.sent_at >= now() - interval '30 days'),
         count(m.id) filter (where m.status = 'complained' and m.sent_at >= now() - interval '30 days'),
         count(m.id) filter (where m.unsubscribed_at is not null and m.status <> 'complained' and m.sent_at >= now() - interval '30 days'),
         count(m.id) filter (where m.status in ('queued', 'sending')),
         max(m.sent_at)
    from public.email_accounts a
    cross join d
    left join public.email_messages m on m.artist_id = a.artist_id
   group by a.artist_id, d.day, d.month
   order by (a.paused_at is not null) desc,
            count(m.id) filter (where m.status = 'complained' and m.sent_at >= now() - interval '30 days') desc,
            count(m.id) filter (where m.status = 'bounced' and m.sent_at >= now() - interval '30 days') desc,
            count(m.id) filter (where m.sent_at >= now() - interval '30 days') desc,
            a.from_name
$$;
revoke execute on function public.email_admin_artists() from public, anon, authenticated;
grant execute on function public.email_admin_artists() to service_role;

-- One artist's emails with their numbers, newest first. Welcome emails are
-- grouped by their words, so each version is read once.
create function public.email_admin_sent(p_artist uuid)
returns table (email_id uuid, kind text, status text, subject text, body text, button_label text, button_url text, city text, first_at timestamptz, last_at timestamptz,
               total bigint, sent bigint, bounced bigint, complained bigint, unsubscribed bigint)
language sql stable security definer set search_path = '' as $$
  select m.email_id, m.kind, coalesce(e.status, 'sent'), coalesce(e.subject, m.subject), coalesce(e.body, m.body),
         coalesce(e.button_label, m.button_label, ''), coalesce(e.button_url, m.button_url, ''), coalesce(e.city, ''),
         min(m.created_at), max(m.created_at), count(*),
         count(*) filter (where m.status in ('sent', 'delivered', 'bounced', 'complained')),
         count(*) filter (where m.status = 'bounced'),
         count(*) filter (where m.status = 'complained'),
         count(*) filter (where m.unsubscribed_at is not null and m.status <> 'complained')
    from public.email_messages m
    left join public.emails e on e.id = m.email_id
   where m.artist_id = p_artist
   group by 1, 2, 3, 4, 5, 6, 7, 8
   order by max(m.created_at) desc
   limit 100
$$;
revoke execute on function public.email_admin_sent(uuid) from public, anon, authenticated;
grant execute on function public.email_admin_sent(uuid) to service_role;
