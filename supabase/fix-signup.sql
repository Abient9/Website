-- Cyber Vault: consolidated sign-up fix (fix-signup.sql)
-- =====================================================================
-- Run this ONCE in the Supabase SQL Editor (Dashboard > SQL Editor >
-- New query, paste, Run). It is IDEMPOTENT: safe to paste and re-run.
--
-- Use this INSTEAD of re-running the individual migrations, or AFTER
-- them if they were only partly run. It consolidates everything the
-- project needs from 001_init_cybervault.sql, 002_email_login_profile.sql
-- and 003_fix_name_availability.sql, WITH the trigger/backfill defects
-- fixed:
--   * handle_new_user() NEVER blocks creating the auth user. The old
--     version raised when the placeholder 'Operator' was already taken,
--     when the suffix-retry insert raised, or on a check_violation
--     (e.g. too-short name) — Supabase surfaced that as
--     "Database error saving new user" and NO account was created.
--     Now every profile insert is guarded, ALL exceptions are swallowed,
--     NEW is always returned, and the app's ChooseDisplayNameScreen
--     creates the profile later if needed.
--   * The backfill no longer inserts the same 'Operator' for every
--     missing auth user (that violates the unique lower(name) index as
--     soon as 2+ users are missing). Each user gets a unique
--     'Operator-<8 chars of their own id>' placeholder.
--
-- It contains no secrets. If running 001 first failed with
--   ERROR 42P01: relation "public.profiles" does not exist
-- that meant 001 had never been run — this file creates the tables too,
-- so running ONLY this file is enough.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. Tables (create if not exists) + profile columns
-- ---------------------------------------------------------------------
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  name text not null check (char_length(name) between 2 and 24),
  created_at timestamptz not null default now()
);

alter table public.profiles
  add column if not exists bio text not null default '' check (char_length(bio) <= 160),
  add column if not exists location text not null default '',
  add column if not exists avatar_url text,
  add column if not exists is_public boolean not null default true,
  add column if not exists links jsonb not null default '{}'::jsonb,
  add column if not exists updated_at timestamptz not null default now();

create unique index if not exists profiles_name_lower_idx
  on public.profiles (lower(name));

create table if not exists public.books (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  section text not null check (section in ('cybersec', 'ethical-hacking')),
  title text not null check (char_length(title) > 0),
  status text not null default 'Reading' check (status in ('Reading', 'Queued', 'Completed')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists books_user_id_idx on public.books(user_id);

create table if not exists public.notes (
  id uuid primary key default gen_random_uuid(),
  book_id uuid not null references public.books(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  title text not null check (char_length(title) > 0),
  content text not null default '',
  code text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists notes_book_id_idx on public.notes(book_id);
create index if not exists notes_user_id_idx on public.notes(user_id);

create table if not exists public.commands (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  os text not null check (os in ('windows', 'linux')),
  command text not null check (char_length(command) > 0),
  notes text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists commands_user_id_idx on public.commands(user_id);

-- ---------------------------------------------------------------------
-- 2. set_updated_at() + triggers (books / notes / commands / profiles)
-- ---------------------------------------------------------------------
create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists books_set_updated_at on public.books;
create trigger books_set_updated_at
  before update on public.books
  for each row execute function public.set_updated_at();

drop trigger if exists notes_set_updated_at on public.notes;
create trigger notes_set_updated_at
  before update on public.notes
  for each row execute function public.set_updated_at();

drop trigger if exists commands_set_updated_at on public.commands;
create trigger commands_set_updated_at
  before update on public.commands
  for each row execute function public.set_updated_at();

drop trigger if exists profiles_set_updated_at on public.profiles;
create trigger profiles_set_updated_at
  before update on public.profiles
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------
-- 3. Display-name availability: returns ONLY true/false, nothing else.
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
-- 4. Profile row on new auth user — NEVER-BLOCKING (see header).
--    SECURITY DEFINER, fixed search_path=public.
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
-- unique placeholder per user; `on conflict do nothing` (no target)
-- covers both id and name collisions, so one colliding row cannot
-- abort the whole backfill.
insert into public.profiles (id, name)
select u.id, 'Operator-' || substr(replace(u.id::text, '-', ''), 1, 8)
from auth.users u
left join public.profiles p on p.id = u.id
where p.id is null
on conflict do nothing;

-- ---------------------------------------------------------------------
-- 5. Row Level Security
--    Profiles: any authenticated user can read; only owner can
--    insert/update/delete. Books/notes/commands: readable by the owner,
--    or by any authenticated user ONLY when the owner's profile is
--    public (is_public = true). Name, avatar and bio stay visible
--    either way (profiles contain no email address).
-- ---------------------------------------------------------------------
alter table public.profiles enable row level security;
alter table public.books enable row level security;
alter table public.notes enable row level security;
alter table public.commands enable row level security;

drop policy if exists "Profiles readable by authenticated users" on public.profiles;
create policy "Profiles readable by authenticated users"
  on public.profiles for select
  to authenticated
  using (true);

drop policy if exists "Users can insert own profile" on public.profiles;
create policy "Users can insert own profile"
  on public.profiles for insert
  to authenticated
  with check (id = auth.uid());

drop policy if exists "Users can update own profile" on public.profiles;
create policy "Users can update own profile"
  on public.profiles for update
  to authenticated
  using (id = auth.uid())
  with check (id = auth.uid());

drop policy if exists "Users can delete own profile" on public.profiles;
create policy "Users can delete own profile"
  on public.profiles for delete
  to authenticated
  using (id = auth.uid());

drop policy if exists "Books readable by authenticated users" on public.books;
drop policy if exists "Books readable by owner or when owner is public" on public.books;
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

drop policy if exists "Users can insert own books" on public.books;
create policy "Users can insert own books"
  on public.books for insert
  to authenticated
  with check (user_id = auth.uid());

drop policy if exists "Users can update own books" on public.books;
create policy "Users can update own books"
  on public.books for update
  to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

drop policy if exists "Users can delete own books" on public.books;
create policy "Users can delete own books"
  on public.books for delete
  to authenticated
  using (user_id = auth.uid());

drop policy if exists "Notes readable by authenticated users" on public.notes;
drop policy if exists "Notes readable by owner or when owner is public" on public.notes;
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

drop policy if exists "Users can insert own notes" on public.notes;
create policy "Users can insert own notes"
  on public.notes for insert
  to authenticated
  with check (user_id = auth.uid());

drop policy if exists "Users can update own notes" on public.notes;
create policy "Users can update own notes"
  on public.notes for update
  to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

drop policy if exists "Users can delete own notes" on public.notes;
create policy "Users can delete own notes"
  on public.notes for delete
  to authenticated
  using (user_id = auth.uid());

drop policy if exists "Commands readable by authenticated users" on public.commands;
drop policy if exists "Commands readable by owner or when owner is public" on public.commands;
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

drop policy if exists "Users can insert own commands" on public.commands;
create policy "Users can insert own commands"
  on public.commands for insert
  to authenticated
  with check (user_id = auth.uid());

drop policy if exists "Users can update own commands" on public.commands;
create policy "Users can update own commands"
  on public.commands for update
  to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

drop policy if exists "Users can delete own commands" on public.commands;
create policy "Users can delete own commands"
  on public.commands for delete
  to authenticated
  using (user_id = auth.uid());

-- ---------------------------------------------------------------------
-- 6. Avatars storage bucket + policies.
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

-- ---------------------------------------------------------------------
-- 7. Quick checks (run these separately in the SQL Editor after the
--    file above succeeds — they only read, they change nothing):
--      select public.is_display_name_available('somebrandnewname12345');
--        -- expect: true (false for a name already in public.profiles)
--      select * from public.profiles order by created_at desc limit 5;
--      select trigger_name from information_schema.triggers
--        where event_object_table = 'users'
--        and trigger_name = 'on_auth_user_created';
--        -- expect: 1 row
-- ---------------------------------------------------------------------

-- =====================================================================
-- Admin role (same as supabase/migrations/004_admin_role.sql)
-- =====================================================================
-- Cyber Vault: Admin role + admin RLS (004)
-- Run AFTER 001/002/003 (or after supabase/fix-signup.sql).
-- Idempotent: re-running it is safe.
--
-- This file contains NO password and NO secret. The Admin account itself is
-- created server-side by the seed-admin Edge Function, which reads the name
-- and password from the ADMIN_NAME / ADMIN_PASSWORD Supabase secrets and
-- uses the service-role key. Nothing here creates a login.
--
-- Order matters: run this migration BEFORE using the updated website,
-- because the site now reads profiles.role.

-- ---------------------------------------------------------------------
-- 1. Role column: 'admin' | 'user', everyone is a normal user by default.
-- ---------------------------------------------------------------------
alter table public.profiles
  add column if not exists role text not null default 'user';

-- Add the check constraint only if it is not there yet (idempotent).
do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'profiles_role_check'
      and conrelid = 'public.profiles'::regclass
  ) then
    alter table public.profiles
      add constraint profiles_role_check check (role in ('admin', 'user'));
  end if;
end $$;

-- Any row that somehow has another value becomes a normal user.
update public.profiles set role = 'user'
where role not in ('admin', 'user');

create index if not exists profiles_role_idx on public.profiles(role);

-- ---------------------------------------------------------------------
-- 2. is_admin(): used by the admin RLS policies below.
--    SECURITY DEFINER so policy checks do not recurse into profiles RLS.
--    It only ever answers about the CALLER (auth.uid()).
-- ---------------------------------------------------------------------
create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.profiles
    where id = auth.uid() and role = 'admin'
  );
$$;

revoke all on function public.is_admin() from public;
grant execute on function public.is_admin() to authenticated;

-- ---------------------------------------------------------------------
-- 3. Nobody can promote themselves.
--    RLS alone cannot restrict a single column, so a trigger guards role:
--    - A normal signed-in user (authenticated/anon) can never INSERT a
--      profile with role='admin' (it is forced back to 'user') and can
--      never UPDATE role at all — not even an existing admin via the API.
--    - Only server-side callers change roles: the service-role key
--      (seed-admin / admin-delete-user Edge Functions) or direct SQL in
--      the dashboard SQL Editor (postgres), where auth.role() is null.
-- ---------------------------------------------------------------------
create or replace function public.guard_profile_role()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if coalesce(auth.role(), '') in ('authenticated', 'anon') then
    if tg_op = 'INSERT' then
      new.role := 'user';
    elsif tg_op = 'UPDATE' and new.role is distinct from old.role then
      raise exception 'Role cannot be changed from the app'
        using errcode = '42501';
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists profiles_guard_role on public.profiles;
create trigger profiles_guard_role
  before insert or update on public.profiles
  for each row execute function public.guard_profile_role();

-- ---------------------------------------------------------------------
-- 4. Admin RLS: admins can read / insert / update / delete EVERYTHING in
--    profiles, books, notes and commands (including private research).
--    These are additional permissive policies; every existing owner /
--    public-visibility policy for normal users is left untouched.
--    (There is no tools table — Tools are local browser utilities. If a
--    public.tools table is ever added, section 6 covers it automatically.)
-- ---------------------------------------------------------------------

-- Profiles (SELECT is already open to authenticated users; admin also gets
-- insert/update/delete for any profile. Role changes still go through the
-- guard trigger above, so even an admin cannot edit roles from the app.)
drop policy if exists "Admins can insert any profile" on public.profiles;
create policy "Admins can insert any profile"
  on public.profiles for insert
  to authenticated
  with check (public.is_admin());

drop policy if exists "Admins can update any profile" on public.profiles;
create policy "Admins can update any profile"
  on public.profiles for update
  to authenticated
  using (public.is_admin())
  with check (public.is_admin());

drop policy if exists "Admins can delete any profile" on public.profiles;
create policy "Admins can delete any profile"
  on public.profiles for delete
  to authenticated
  using (public.is_admin());

-- Books
drop policy if exists "Admins can read all books" on public.books;
create policy "Admins can read all books"
  on public.books for select
  to authenticated
  using (public.is_admin());

drop policy if exists "Admins can insert any books" on public.books;
create policy "Admins can insert any books"
  on public.books for insert
  to authenticated
  with check (public.is_admin());

drop policy if exists "Admins can update any books" on public.books;
create policy "Admins can update any books"
  on public.books for update
  to authenticated
  using (public.is_admin())
  with check (public.is_admin());

drop policy if exists "Admins can delete any books" on public.books;
create policy "Admins can delete any books"
  on public.books for delete
  to authenticated
  using (public.is_admin());

-- Notes
drop policy if exists "Admins can read all notes" on public.notes;
create policy "Admins can read all notes"
  on public.notes for select
  to authenticated
  using (public.is_admin());

drop policy if exists "Admins can insert any notes" on public.notes;
create policy "Admins can insert any notes"
  on public.notes for insert
  to authenticated
  with check (public.is_admin());

drop policy if exists "Admins can update any notes" on public.notes;
create policy "Admins can update any notes"
  on public.notes for update
  to authenticated
  using (public.is_admin())
  with check (public.is_admin());

drop policy if exists "Admins can delete any notes" on public.notes;
create policy "Admins can delete any notes"
  on public.notes for delete
  to authenticated
  using (public.is_admin());

-- Commands
drop policy if exists "Admins can read all commands" on public.commands;
create policy "Admins can read all commands"
  on public.commands for select
  to authenticated
  using (public.is_admin());

drop policy if exists "Admins can insert any commands" on public.commands;
create policy "Admins can insert any commands"
  on public.commands for insert
  to authenticated
  with check (public.is_admin());

drop policy if exists "Admins can update any commands" on public.commands;
create policy "Admins can update any commands"
  on public.commands for update
  to authenticated
  using (public.is_admin())
  with check (public.is_admin());

drop policy if exists "Admins can delete any commands" on public.commands;
create policy "Admins can delete any commands"
  on public.commands for delete
  to authenticated
  using (public.is_admin());

-- ---------------------------------------------------------------------
-- 5. Avatars storage: admins may update/delete any avatar file (normal
--    users keep own-folder-only access from 002).
-- ---------------------------------------------------------------------
drop policy if exists "Admins can update any avatar" on storage.objects;
create policy "Admins can update any avatar"
  on storage.objects for update
  to authenticated
  using (bucket_id = 'avatars' and public.is_admin())
  with check (bucket_id = 'avatars' and public.is_admin());

drop policy if exists "Admins can delete any avatar" on storage.objects;
create policy "Admins can delete any avatar"
  on storage.objects for delete
  to authenticated
  using (bucket_id = 'avatars' and public.is_admin());

-- ---------------------------------------------------------------------
-- 6. Tools table, IF one exists (it does not today — Tools are local).
--    Guarded so this migration still runs cleanly without it.
-- ---------------------------------------------------------------------
do $$
begin
  if to_regclass('public.tools') is not null then
    execute 'alter table public.tools enable row level security';
    execute 'drop policy if exists "Admins can read all tools" on public.tools';
    execute 'create policy "Admins can read all tools" on public.tools
             for select to authenticated using (public.is_admin())';
    execute 'drop policy if exists "Admins can insert any tools" on public.tools';
    execute 'create policy "Admins can insert any tools" on public.tools
             for insert to authenticated with check (public.is_admin())';
    execute 'drop policy if exists "Admins can update any tools" on public.tools';
    execute 'create policy "Admins can update any tools" on public.tools
             for update to authenticated
             using (public.is_admin()) with check (public.is_admin())';
    execute 'drop policy if exists "Admins can delete any tools" on public.tools';
    execute 'create policy "Admins can delete any tools" on public.tools
             for delete to authenticated using (public.is_admin())';
  end if;
end $$;
