-- 0011: sign in from Artist OS, tapped twice (fixes 0008).
-- If two requests for one artist arrived together on their first visit, the
-- second could see the link the first had just made and answer "clash" (this
-- email belongs to a different account). It was still refused, so nobody got in
-- wrongly, but the message was wrong. Only the marked check changes; the rest is
-- the same function. Who may call it stays as 0008 set it.

create or replace function public.claim_artist_os_pass(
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
    -- Already linked to a different Artist OS artist. The same artist is fine: a
    -- second tap can get here just after the first one made the link.
    if exists (select 1 from public.artist_os_links l where l.user_id = v_by_email and l.artist_os_user_id <> p_artist_os_user_id) then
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
