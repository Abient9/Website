-- =====================================================================
-- 006_chat_auto_delete_24h.sql — group-chat messages delete themselves
-- after 24 hours.
--
--   * pg_cron runs hourly (minute 17) and deletes chat_messages older
--     than 24 hours. Realtime broadcasts the deletes, so open chats
--     remove them live; the app also hides anything older than 24h.
--   * One immediate cleanup runs now so existing old messages go too.
--
-- Idempotent: safe to run more than once. Contains no secrets.
-- =====================================================================

create extension if not exists pg_cron;

-- Replace any previous version of this job.
select cron.unschedule('delete-old-chat-messages')
where exists (
  select 1 from cron.job where jobname = 'delete-old-chat-messages'
);

select cron.schedule(
  'delete-old-chat-messages',
  '17 * * * *',
  $$delete from public.chat_messages where created_at < now() - interval '24 hours'$$
);

delete from public.chat_messages
where created_at < now() - interval '24 hours';
