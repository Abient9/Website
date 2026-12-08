-- =====================================================================
-- 007_chat_voice_stickers.sql — voice notes + stickers in group chat.
--
--   * chat_messages.kind: 'text' | 'voice' | 'sticker'.
--     Voice rows carry media_path + duration_seconds, body stays ''.
--     Sticker rows carry the sticker character in body.
--   * Private storage bucket 'chat-media' for voice files. Signed-in
--     users can play them (signed URLs), upload only into their own
--     folder, delete only their own; admins can delete any.
--   * The 24-hour job (006) deletes the message rows; the app hides
--     anything older than 24h regardless.
--
-- Idempotent: safe to run more than once. Contains no secrets.
-- =====================================================================

alter table public.chat_messages
  add column if not exists kind text not null default 'text';
alter table public.chat_messages
  add column if not exists media_path text;
alter table public.chat_messages
  add column if not exists duration_seconds integer;

alter table public.chat_messages
  drop constraint if exists chat_messages_body_check;
alter table public.chat_messages
  drop constraint if exists chat_messages_kind_check;
alter table public.chat_messages
  add constraint chat_messages_kind_check
  check (kind in ('text', 'voice', 'sticker'));
alter table public.chat_messages
  add constraint chat_messages_body_check check (
    (kind = 'voice' and media_path is not null and char_length(body) <= 1000)
    or (kind in ('text', 'sticker') and char_length(body) between 1 and 1000)
  );

insert into storage.buckets (id, name, public)
values ('chat-media', 'chat-media', false)
on conflict (id) do update set public = false;

drop policy if exists "chat_media_select_authenticated" on storage.objects;
create policy "chat_media_select_authenticated"
  on storage.objects for select
  to authenticated
  using (bucket_id = 'chat-media');

drop policy if exists "chat_media_insert_own" on storage.objects;
create policy "chat_media_insert_own"
  on storage.objects for insert
  to authenticated
  with check (
    bucket_id = 'chat-media'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

drop policy if exists "chat_media_delete_own" on storage.objects;
create policy "chat_media_delete_own"
  on storage.objects for delete
  to authenticated
  using (
    bucket_id = 'chat-media'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

drop policy if exists "chat_media_delete_admin" on storage.objects;
create policy "chat_media_delete_admin"
  on storage.objects for delete
  to authenticated
  using (bucket_id = 'chat-media' and public.is_admin());
