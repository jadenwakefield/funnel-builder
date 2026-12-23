-- 0008: sign in from Artist OS (docs/ARTIST-OS-SIGN-IN.md).
-- Adds two tables and one function. It changes no existing table or row.
--   * artist_os_links: which Artist OS artist owns which builder account.
--     Kept for the merge, which needs exactly this map.
--   * artist_os_used_passes: the one-time ids already used.
-- RLS is on with no policies, and browsers have no grants: only the server
-- (service-role key) can reach any of this.

create table public.artist_os_links (
  user_id uuid primary key references auth.users (id) on delete cascade,
  artist_os_user_id uuid not null unique,
  linked_at timestamptz not null default now()
);
alter table public.artist_os_links enable row level security;
revoke all on public.artist_os_links from public, anon, authenticated;
grant select, insert, delete on public.artist_os_links to service_role;

create table public.artist_os_used_passes (
  pass_id uuid primary key,
  expires_at timestamptz not null
);
create index artist_os_used_passes_expiry_idx on public.artist_os_used_passes (expires_at);
alter table public.artist_os_used_passes enable row level security;
revoke all on public.artist_os_used_passes from public, anon, authenticated;
grant select, insert, delete on public.artist_os_used_passes to service_role;

-- claim_artist_os_pass: decides which builder account a pass opens, and uses
-- the pass up, in one transaction. The server has already checked the
-- signature, who it's for and the expiry.
--
-- Returns { status, user_id?, email?, email_confirmed? }:
--   ok           the pass is used and the account is linked
--   create       the pass is used; no account yet, so the server makes one
--   switch       someone else is signed in and hasn't agreed (pass NOT used)
--   used         this pass was used before
--   unconfirmed  first link, but Artist OS hasn't confirmed the email
--   clash        the email belongs to a different builder account
create function public.claim_artist_os_pass(
  p_pass_id uuid,
  p_expires_at timestamptz,
  p_artist_os_user_id uuid,
  p_email text,
  p_email_confirmed boolean,
  p_current_user_id uuid,   -- who is signed in on this browser, or null
  p_switch_ok boolean       -- they agreed to switch accounts
) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_linked uuid;
  v_by_email uuid;
  v_target uuid;
  v_email text;
  v_confirmed boolean;
begin
  -- Clear out old ids. A pass is refused by its expiry long before this.
  delete from public.artist_os_used_passes where expires_at < now() - interval '1 hour';

  if exists (select 1 from public.artist_os_used_passes where pass_id = p_pass_id) then
    return jsonb_build_object('status', 'used');
  end if;

  select l.user_id into v_linked from public.artist_os_links l where l.artist_os_user_id = p_artist_os_user_id;
  select u.id into v_by_email from auth.users u where lower(u.email) = lower(p_email) and not u.is_sso_user;

  if v_linked is not null then
    -- The id always wins. The email may have changed, but not to someone else's.
    if v_by_email is not null and v_by_email <> v_linked then
      return jsonb_build_object('status', 'clash');
    end if;
    v_target := v_linked;
  else
    if not coalesce(p_email_confirmed, false) then
      return jsonb_build_object('status', 'unconfirmed');
    end if;
    -- Already linked to a different Artist OS artist.
    if exists (select 1 from public.artist_os_links l where l.user_id = v_by_email) then
      return jsonb_build_object('status', 'clash');
    end if;
    v_target := v_by_email;
  end if;

  if v_target is not null then
    select u.email, u.email_confirmed_at is not null into v_email, v_confirmed from auth.users u where u.id = v_target;
  end if;

  if p_current_user_id is not null and p_current_user_id is distinct from v_target and not coalesce(p_switch_ok, false) then
    return jsonb_build_object('status', 'switch', 'email', coalesce(v_email, p_email));
  end if;

  -- Use the pass. If two requests arrive together, the second waits here for
  -- the first, then finds the id taken.
  insert into public.artist_os_used_passes (pass_id, expires_at) values (p_pass_id, p_expires_at)
  on conflict (pass_id) do nothing;
  if not found then return jsonb_build_object('status', 'used'); end if;

  if v_target is null then return jsonb_build_object('status', 'create'); end if;

  if v_linked is null then
    -- Two different passes for one first link: the same pair is fine, and any
    -- other pair is stopped by the unique rules (the error undoes everything).
    insert into public.artist_os_links (user_id, artist_os_user_id) values (v_target, p_artist_os_user_id)
    on conflict do nothing;
    if not exists (select 1 from public.artist_os_links l where l.user_id = v_target and l.artist_os_user_id = p_artist_os_user_id) then
      raise exception 'artist os link conflict' using errcode = '23505';
    end if;
  end if;

  return jsonb_build_object('status', 'ok', 'user_id', v_target, 'email', v_email, 'email_confirmed', v_confirmed);
end $$;
revoke execute on function public.claim_artist_os_pass(uuid, timestamptz, uuid, text, boolean, uuid, boolean) from public, anon, authenticated;
grant execute on function public.claim_artist_os_pass(uuid, timestamptz, uuid, text, boolean, uuid, boolean) to service_role;
