-- Cyber Vault: Initial Schema & Row Level Security
-- Run this in Supabase SQL Editor (or via supabase db push)

-- 1. Profiles table
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  name text not null check (char_length(name) between 2 and 24),
  created_at timestamptz not null default now()
);

create unique index if not exists profiles_name_lower_idx
  on public.profiles (lower(name));

-- 2. Books table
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

-- 3. Notes table (nested inside books)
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

-- 4. Commands table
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

-- 5. Updated_at trigger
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

-- 6. Row Level Security (RLS)
alter table public.profiles enable row level security;
alter table public.books enable row level security;
alter table public.notes enable row level security;
alter table public.commands enable row level security;

-- Profiles: any authenticated user can read; only owner can insert/update/delete
create policy "Profiles readable by authenticated users"
  on public.profiles for select
  to authenticated
  using (true);

create policy "Users can insert own profile"
  on public.profiles for insert
  to authenticated
  with check (id = auth.uid());

create policy "Users can update own profile"
  on public.profiles for update
  to authenticated
  using (id = auth.uid())
  with check (id = auth.uid());

create policy "Users can delete own profile"
  on public.profiles for delete
  to authenticated
  using (id = auth.uid());

-- Books: any authenticated user can read; only owner can insert/update/delete
create policy "Books readable by authenticated users"
  on public.books for select
  to authenticated
  using (true);

create policy "Users can insert own books"
  on public.books for insert
  to authenticated
  with check (user_id = auth.uid());

create policy "Users can update own books"
  on public.books for update
  to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

create policy "Users can delete own books"
  on public.books for delete
  to authenticated
  using (user_id = auth.uid());

-- Notes: any authenticated user can read; only owner can insert/update/delete
create policy "Notes readable by authenticated users"
  on public.notes for select
  to authenticated
  using (true);

create policy "Users can insert own notes"
  on public.notes for insert
  to authenticated
  with check (user_id = auth.uid());

create policy "Users can update own notes"
  on public.notes for update
  to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

create policy "Users can delete own notes"
  on public.notes for delete
  to authenticated
  using (user_id = auth.uid());

-- Commands: any authenticated user can read; only owner can insert/update/delete
create policy "Commands readable by authenticated users"
  on public.commands for select
  to authenticated
  using (true);

create policy "Users can insert own commands"
  on public.commands for insert
  to authenticated
  with check (user_id = auth.uid());

create policy "Users can update own commands"
  on public.commands for update
  to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

create policy "Users can delete own commands"
  on public.commands for delete
  to authenticated
  using (user_id = auth.uid());
