-- The country a fan picked on a form ("AU"). A mobile typed the local way gets
-- that country's code, so it's saved in full: +61400123456.
-- Fans saved before this stay exactly as they are, with no country.
alter table public.fan_contacts add column country text check (country ~ '^[A-Z]{2}$');
