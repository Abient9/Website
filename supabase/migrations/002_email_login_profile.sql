-- Cyber Vault: Email login + Profile page (002)
-- Run this in the Supabase SQL Editor AFTER 001_init_cybervault.sql.
-- It is idempotent where sensible: re-running it is safe.
-- NOTE: this file contains no secrets. The service-role key lives only in
-- the delete-account Edge Function's environment (Supabase dashboard >
-- Edge Functions > delete-account > Secrets), never in browser code or .env.

-- ---------------------------------------------------------------------
-- 1. Profile columns
-- ---------------------------------------------------------------------
alter table public.profiles
  add column if not exists bio text not null default '' check (char_length(bio) <= 160),
  add column if not exists location text not null default '',
  add column if not exists avatar_url text,
  add column if not exists is_public boolean not null default true,
  add column if not exists links jsonb not null default '{}'::jsonb,
  add column if not exists updated_at timestamptz not null default now();

drop trigger if exists profiles_set_updated_at on public.profiles;
create trigger profiles_set_updated_at
  before update on public.profiles
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------
-- 2. Display-name availability: returns ONLY true/false, nothing else.
--    SECURITY DEFINER so it can read profiles without exposing rows.
-- ---------------------------------------------------------------------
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

-- ---------------------------------------------------------------------
-- 3. Profile row on new auth user (works even before email is verified).
--    Uses the display name from sign-up metadata.
--    NEVER-BLOCKING: every profile insert is wrapped so that ANY failure
--    (name already taken, too-short name / check_violation, or anything
--    else) is swallowed and NEW is still returned. A failing trigger
--    used to abort the whole auth.users insert with
--    "Database error saving new user", so no account could be created
--    at all. If no profile row is created here, the app's
--    ChooseDisplayNameScreen creates it later via createProfileForUser.
-- ---------------------------------------------------------------------
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_name text;
  v_suffix text;
begin
  -- Outer guard: no exception raised here may ever block auth-user creation.
  begin
    v_name := nullif(trim(coalesce(
      new.raw_user_meta_data ->> 'display_name',
      new.raw_user_meta_data ->> 'name',
      ''
    )), '');

    if v_name is null or char_length(v_name) < 2 then
      -- No usable display name supplied: unique placeholder per user, so
      -- the app can show "Choose your display name".
      v_name := 'Operator-' || substr(replace(new.id::text, '-', ''), 1, 8);
    end if;

    if char_length(v_name) > 24 then
      v_name := left(v_name, 24);
    end if;

    -- Try the requested name first; on a clash, add a suffix.
    -- Each attempt is guarded: a second failure is swallowed too.
    begin
      insert into public.profiles (id, name) values (new.id, v_name);
    exception when unique_violation then
      begin
        v_suffix := '-' || substr(replace(gen_random_uuid()::text, '-', ''), 1, 4);
        if char_length(v_name) + char_length(v_suffix) > 24 then
          v_name := left(v_name, 24 - char_length(v_suffix));
        end if;
        insert into public.profiles (id, name)
        values (new.id, v_name || v_suffix)
        on conflict do nothing;
      exception when others then
        null; -- never block auth-user creation
      end;
    end;
  exception when others then
    null; -- never block auth-user creation (covers check_violation etc.)
  end;

  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- Backfill for any auth users created before this trigger existed:
-- create a placeholder profile only where one is missing.
-- One UNIQUE placeholder per user ('Operator-' + 8 chars of their own id):
-- the old version inserted the same 'Operator' for everyone, which
-- violates the unique lower(name) index as soon as 2+ users are missing.
-- `on conflict do nothing` (no target) also covers a name collision, so
-- a single colliding row cannot abort the whole backfill.
insert into public.profiles (id, name)
select u.id, 'Operator-' || substr(replace(u.id::text, '-', ''), 1, 8)
from auth.users u
left join public.profiles p on p.id = u.id
where p.id is null
on conflict do nothing;

-- ---------------------------------------------------------------------
-- 4. Privacy RLS: books / notes / commands are readable by the owner,
--    or by any authenticated user ONLY when the owner's profile is public.
--    Name, avatar and bio stay visible either way (profiles SELECT is
--    unchanged: any authenticated user can read profiles, which contain
--    no email address).
-- ---------------------------------------------------------------------
drop policy if exists "Books readable by authenticated users" on public.books;
create policy "Books readable by owner or when owner is public"
  on public.books for select
  to authenticated
  using (
    user_id = auth.uid()
    or exists (
      select 1 from public.profiles p
      where p.id = books.user_id and p.is_public = true
    )
  );

drop policy if exists "Notes readable by authenticated users" on public.notes;
create policy "Notes readable by owner or when owner is public"
  on public.notes for select
  to authenticated
  using (
    user_id = auth.uid()
    or exists (
      select 1 from public.profiles p
      where p.id = notes.user_id and p.is_public = true
    )
  );

drop policy if exists "Commands readable by authenticated users" on public.commands;
create policy "Commands readable by owner or when owner is public"
  on public.commands for select
  to authenticated
  using (
    user_id = auth.uid()
    or exists (
      select 1 from public.profiles p
      where p.id = commands.user_id and p.is_public = true
    )
  );

-- ---------------------------------------------------------------------
-- 5. Avatars storage bucket + policies.
--    Public read; write/delete only inside the caller's own folder
--    (first path segment = the user's auth id).
--    If `insert into storage.buckets` is not permitted in your project,
--    create the bucket named "avatars" (public) in the dashboard instead:
--    Storage > Create bucket > name "avatars", Public bucket ON.
-- ---------------------------------------------------------------------
insert into storage.buckets (id, name, public)
values ('avatars', 'avatars', true)
on conflict (id) do update set public = true;

drop policy if exists "Avatars are publicly readable" on storage.objects;
create policy "Avatars are publicly readable"
  on storage.objects for select
  to public
  using (bucket_id = 'avatars');

drop policy if exists "Users can upload their own avatar" on storage.objects;
create policy "Users can upload their own avatar"
  on storage.objects for insert
  to authenticated
  with check (
    bucket_id = 'avatars'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

drop policy if exists "Users can update their own avatar" on storage.objects;
create policy "Users can update their own avatar"
  on storage.objects for update
  to authenticated
  using (
    bucket_id = 'avatars'
    and (storage.foldername(name))[1] = auth.uid()::text
  )
  with check (
    bucket_id = 'avatars'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

drop policy if exists "Users can delete their own avatar" on storage.objects;
create policy "Users can delete their own avatar"
  on storage.objects for delete
  to authenticated
  using (
    bucket_id = 'avatars'
    and (storage.foldername(name))[1] = auth.uid()::text
  );
