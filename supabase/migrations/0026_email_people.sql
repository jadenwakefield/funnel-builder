-- Who an email goes to, without needing a city: everyone, the fans in some
-- countries, or people picked by name. Both empty: everyone (or `city` and `who`,
-- as before). The builder works out the list and send_email() still keeps it to
-- this artist's own fans who can be emailed, so a made-up id here does nothing.
-- RLS on public.emails is unchanged (0012): artists read and write their own.
alter table public.emails
  add column countries text[] not null default '{}' check (cardinality(countries) <= 250),
  add column fans uuid[] not null default '{}' check (cardinality(fans) <= 200);
grant insert (countries, fans), update (countries, fans) on public.emails to authenticated;
