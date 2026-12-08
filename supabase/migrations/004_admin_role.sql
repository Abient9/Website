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
