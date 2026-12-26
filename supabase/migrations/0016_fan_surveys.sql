-- 0016: fan surveys (docs/SURVEYS.md). An artist writes a few questions, emails
-- them to their fans, and sees who said what.
-- Adds two tables and two functions, and changes nothing that's live. Safe to
-- run before the new code goes online.
-- Rules:
--   * RLS on. Artists read and write their own surveys, and read the answers.
--     Nobody signed in can write an answer.
--   * A fan is known by the email they opened: every email we send has its own
--     random id (email_messages.id), and the link in it carries that id. So
--     nobody types their address, and a link never contains it.
--   * That id can answer a survey and nothing else. It can't unsubscribe
--     anyone, and no name, address or earlier answer is ever given back.
--   * One set of answers per fan. Answering again replaces it.
--   * Removing a fan removes their answers.

create table public.surveys (
  id uuid primary key default gen_random_uuid(),
  artist_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  title text not null default '' check (char_length(title) <= 100),
  intro text not null default '' check (char_length(intro) <= 1000),
  questions jsonb not null default '[]'::jsonb check (jsonb_typeof(questions) = 'array' and octet_length(questions::text) <= 200000),
  -- What they see once they've answered, with a thank-you link if there is one.
  thanks text not null default '' check (char_length(thanks) <= 1000),
  link_label text not null default '' check (char_length(link_label) <= 40),
  link_url text not null default '' check (link_url = '' or (link_url ~* '^https?://' and char_length(link_url) <= 2000)),
  version integer not null default 0, -- goes up with each save, so two open tabs can't undo each other
  closed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index surveys_artist_idx on public.surveys (artist_id, created_at desc);
alter table public.surveys enable row level security;
create policy surveys_own_select on public.surveys for select to authenticated using (artist_id = (select auth.uid()));
create policy surveys_own_insert on public.surveys for insert to authenticated with check (artist_id = (select auth.uid()));
create policy surveys_own_update on public.surveys for update to authenticated using (artist_id = (select auth.uid())) with check (artist_id = (select auth.uid()));
create policy surveys_own_delete on public.surveys for delete to authenticated using (artist_id = (select auth.uid()));
revoke all on public.surveys from anon, authenticated;
grant select, delete on public.surveys to authenticated;
grant insert (title, intro, questions, thanks, link_label, link_url),
      update (title, intro, questions, thanks, link_label, link_url, version, closed_at, updated_at) on public.surveys to authenticated;

-- answers: [{id, q, a: [..]}]. The question is kept as the fan read it, so
-- changing a survey later never changes what somebody said.
create table public.survey_answers (
  id uuid primary key default gen_random_uuid(),
  survey_id uuid not null references public.surveys (id) on delete cascade,
  artist_id uuid not null references auth.users (id) on delete cascade,
  fan_id uuid not null references public.fan_contacts (id) on delete cascade,
  answers jsonb not null check (jsonb_typeof(answers) = 'array' and octet_length(answers::text) <= 400000),
  answered_at timestamptz not null default now(),
  unique (survey_id, fan_id)
);
create index survey_answers_survey_idx on public.survey_answers (survey_id, answered_at desc);
create index survey_answers_fan_idx on public.survey_answers (fan_id);
create index survey_answers_artist_idx on public.survey_answers (artist_id);
alter table public.survey_answers enable row level security;
create policy survey_answers_own_select on public.survey_answers for select to authenticated using (artist_id = (select auth.uid()));
revoke all on public.survey_answers from anon, authenticated;
grant select on public.survey_answers to authenticated;

-- survey_open: what the page needs when somebody opens a survey link. p_message
-- is the id from the email, or null. Null when there's no such survey.
-- `fan` is true only when that email went to one of this artist's own fans.
create function public.survey_open(p_survey uuid, p_message uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v public.surveys;
  v_fan public.fan_contacts;
begin
  select * into v from public.surveys s where s.id = p_survey;
  if v.id is null then return null; end if;
  select c.* into v_fan from public.email_messages m
    join public.fan_contacts c on c.id = m.fan_id
   where m.id = p_message and m.artist_id = v.artist_id and c.artist_id = v.artist_id;
  return jsonb_build_object(
    'title', v.title, 'intro', v.intro, 'questions', v.questions,
    'thanks', v.thanks, 'link_label', v.link_label, 'link_url', v.link_url,
    'closed', v.closed_at is not null,
    'fan', v_fan.id is not null,
    'answered', exists (select 1 from public.survey_answers a where a.survey_id = v.id and a.fan_id = v_fan.id),
    'artist', coalesce(
      (select a.from_name from public.email_accounts a where a.artist_id = v.artist_id),
      (select p.display_name from public.profiles p where p.user_id = v.artist_id)),
    -- The look of the funnel they joined, or else the artist's newest live one.
    'theme', (select f.published->'theme' from public.funnels f
               where f.artist_id = v.artist_id and f.published is not null
               order by (f.id = v_fan.funnel_id) desc nulls last, f.published_at desc nulls last limit 1)
  );
end $$;
revoke execute on function public.survey_open(uuid, uuid) from public, anon, authenticated;
grant execute on function public.survey_open(uuid, uuid) to service_role;

-- survey_answer: saves what a fan said. The server has checked the answers fit
-- the questions. p_city: they were asked where they live, so their fan entry
-- gets it too, and the artist can email that city.
create function public.survey_answer(p_survey uuid, p_message uuid, p_answers jsonb, p_city text) returns text
language plpgsql security definer set search_path = '' as $$
declare
  v public.surveys;
  v_fan uuid;
begin
  select * into v from public.surveys s where s.id = p_survey for share;
  if v.id is null or v.closed_at is not null then return 'closed'; end if;
  select c.id into v_fan from public.email_messages m
    join public.fan_contacts c on c.id = m.fan_id
   where m.id = p_message and m.artist_id = v.artist_id and c.artist_id = v.artist_id
     for update of c;
  if v_fan is null then return 'no fan'; end if;
  insert into public.survey_answers as a (survey_id, artist_id, fan_id, answers)
  values (v.id, v.artist_id, v_fan, p_answers)
  on conflict (survey_id, fan_id) do update set answers = excluded.answers, answered_at = now();
  if btrim(coalesce(p_city, '')) <> '' then
    update public.fan_contacts set city = left(btrim(p_city), 80) where id = v_fan;
  end if;
  return 'saved';
end $$;
revoke execute on function public.survey_answer(uuid, uuid, jsonb, text) from public, anon, authenticated;
grant execute on function public.survey_answer(uuid, uuid, jsonb, text) to service_role;
