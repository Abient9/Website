-- =====================================================================
-- 005_group_chat.sql — one group chat for every Cyber Vault user.
--
--   * chat_messages: every message in the single shared group chat.
--     All signed-in users are in it automatically (no invites/rooms).
--   * chat_reads: one row per user with the time they last read the
--     chat — powers the unread badge and the Instagram-style
--     "seen by" avatars under the last message each person read.
--   * RLS: signed-in users read everything, post as themselves, and can
--     delete only their own messages; admins can delete any message
--     (via the is_admin() helper from 004). Read receipts are visible
--     to all signed-in users, but you can only write your own.
--   * Realtime is enabled for both tables so messages and seen-by
--     update live without refreshing.
--
-- Idempotent: safe to run more than once. Contains no secrets.
-- =====================================================================

create table if not exists public.chat_messages (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  body text not null check (char_length(body) between 1 and 1000),
  created_at timestamptz not null default now()
);

create index if not exists chat_messages_created_at_idx
  on public.chat_messages (created_at desc);

create table if not exists public.chat_reads (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  last_read_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.chat_messages enable row level security;
alter table public.chat_reads enable row level security;

-- chat_messages policies ---------------------------------------------
drop policy if exists "chat_messages_select_authenticated" on public.chat_messages;
create policy "chat_messages_select_authenticated"
  on public.chat_messages for select
  to authenticated
  using (true);

drop policy if exists "chat_messages_insert_own" on public.chat_messages;
create policy "chat_messages_insert_own"
  on public.chat_messages for insert
  to authenticated
  with check (user_id = auth.uid());

drop policy if exists "chat_messages_delete_own" on public.chat_messages;
create policy "chat_messages_delete_own"
  on public.chat_messages for delete
  to authenticated
  using (user_id = auth.uid());

-- Admins can delete any message (moderation).
drop policy if exists "chat_messages_delete_admin" on public.chat_messages;
create policy "chat_messages_delete_admin"
  on public.chat_messages for delete
  to authenticated
  using (public.is_admin());

-- chat_reads policies --------------------------------------------------
drop policy if exists "chat_reads_select_authenticated" on public.chat_reads;
create policy "chat_reads_select_authenticated"
  on public.chat_reads for select
  to authenticated
  using (true);

drop policy if exists "chat_reads_insert_own" on public.chat_reads;
create policy "chat_reads_insert_own"
  on public.chat_reads for insert
  to authenticated
  with check (user_id = auth.uid());

drop policy if exists "chat_reads_update_own" on public.chat_reads;
create policy "chat_reads_update_own"
  on public.chat_reads for update
  to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

-- Realtime: broadcast inserts/updates/deletes to subscribed clients.
do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'chat_messages'
  ) then
    alter publication supabase_realtime add table public.chat_messages;
  end if;
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'chat_reads'
  ) then
    alter publication supabase_realtime add table public.chat_reads;
  end if;
end $$;
