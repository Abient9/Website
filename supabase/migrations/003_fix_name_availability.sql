-- Cyber Vault: fix display-name availability check (003)
-- Run this in the Supabase SQL Editor AFTER 002_email_login_profile.sql.
-- It is idempotent: re-running it is safe.
--
-- Background: the app used to treat ANY failure of the availability check
-- (for example, this function not existing yet because 002 had not been
-- run) as "That name is taken", so every name looked taken. The app code
-- is now fixed to fail open (a failed check is "unknown", never "taken",
-- and the database unique constraint decides at sign-up). This migration
-- re-creates the function so the live check works again when it can.
--
-- To test it in the SQL Editor after running this file:
--   select public.is_display_name_available('somebrandnewname12345');
-- It should return true. A name that already exists in public.profiles
-- should return false.

create or replace function public.is_display_name_available(p_name text)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select not exists (
    select 1 from public.profiles
    where lower(name) = lower(trim(p_name))
  );
$$;

revoke all on function public.is_display_name_available(text) from public;
grant execute on function public.is_display_name_available(text) to anon, authenticated;
