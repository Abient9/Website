import { supabase } from './supabase';

/** One shared group chat: every signed-in user is in it automatically. */

export interface ChatMember {
  id: string;
  name: string;
  avatarUrl: string | null;
  role: 'admin' | 'user';
}

export type ChatMessageKind = 'text' | 'voice' | 'sticker';

export interface ChatMessage {
  id: string;
  userId: string;
  body: string;
  createdAt: string;
  sender: ChatMember | null;
  kind: ChatMessageKind;
  mediaPath: string | null;
  durationSeconds: number | null;
}

export interface ChatRead {
  userId: string;
  lastReadAt: string;
}

interface MessageRow {
  id: string;
  user_id: string;
  body: string;
  created_at: string;
  kind?: string | null;
  media_path?: string | null;
  duration_seconds?: number | null;
}

const MESSAGE_COLUMNS =
  'id, user_id, body, created_at, kind, media_path, duration_seconds';

function rowToMessage(r: MessageRow, sender: ChatMember | null): ChatMessage {
  return {
    id: r.id,
    userId: r.user_id,
    body: r.body,
    createdAt: r.created_at,
    sender,
    kind: r.kind === 'voice' || r.kind === 'sticker' ? r.kind : 'text',
    mediaPath: r.media_path ?? null,
    durationSeconds: r.duration_seconds ?? null,
  };
}

async function fetchMembersByIds(ids: string[]): Promise<Map<string, ChatMember>> {
  const map = new Map<string, ChatMember>();
  if (ids.length === 0) return map;
  const { data } = await supabase
    .from('profiles')
    .select('id, name, avatar_url, role')
    .in('id', ids);
  for (const row of data ?? []) {
    map.set(row.id as string, {
      id: row.id as string,
      name: row.name as string,
      avatarUrl: (row.avatar_url as string | null) ?? null,
      role: row.role === 'admin' ? 'admin' : 'user',
    });
  }
  return map;
}

export async function fetchAllChatMembers(): Promise<ChatMember[]> {
  const { data, error } = await supabase
    .from('profiles')
    .select('id, name, avatar_url, role')
    .order('created_at', { ascending: true });
  if (error) throw error;
  return (data ?? []).map((row) => ({
    id: row.id as string,
    name: row.name as string,
    avatarUrl: (row.avatar_url as string | null) ?? null,
    role: row.role === 'admin' ? ('admin' as const) : ('user' as const),
  }));
}

export async function fetchChatMessages(limit = 100): Promise<ChatMessage[]> {
  // Messages auto-delete after 24 hours (server-side job); never show
  // anything older than that, even before the job's next run.
  const cutoff = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
  const { data, error } = await supabase
    .from('chat_messages')
    .select(MESSAGE_COLUMNS)
    .gt('created_at', cutoff)
    .order('created_at', { ascending: false })
    .limit(limit);
  if (error) throw error;
  const rows = ((data ?? []) as MessageRow[]).reverse();
  const members = await fetchMembersByIds([...new Set(rows.map((r) => r.user_id))]);
  return rows.map((r) => rowToMessage(r, members.get(r.user_id) ?? null));
}

export async function sendChatMessage(
  userId: string,
  body: string
): Promise<ChatMessage> {
  const { data, error } = await supabase
    .from('chat_messages')
    .insert({ user_id: userId, body: body.trim(), kind: 'text' })
    .select(MESSAGE_COLUMNS)
    .single();
  if (error) throw error;
  const row = data as MessageRow;
  const members = await fetchMembersByIds([row.user_id]);
  return rowToMessage(row, members.get(row.user_id) ?? null);
}

export async function sendStickerMessage(
  userId: string,
  sticker: string
): Promise<ChatMessage> {
  const { data, error } = await supabase
    .from('chat_messages')
    .insert({ user_id: userId, body: sticker, kind: 'sticker' })
    .select(MESSAGE_COLUMNS)
    .single();
  if (error) throw error;
  const row = data as MessageRow;
  const members = await fetchMembersByIds([row.user_id]);
  return rowToMessage(row, members.get(row.user_id) ?? null);
}

/** Upload a recorded voice note to the private chat-media bucket, then post it. */
export async function sendVoiceMessage(
  userId: string,
  blob: Blob,
  durationSeconds: number
): Promise<ChatMessage> {
  const ext = blob.type.includes('mp4')
    ? 'm4a'
    : blob.type.includes('ogg')
      ? 'ogg'
      : 'webm';
  const path = `${userId}/${crypto.randomUUID()}.${ext}`;
  const { error: uploadError } = await supabase.storage
    .from('chat-media')
    .upload(path, blob, { contentType: blob.type || 'audio/webm' });
  if (uploadError) throw uploadError;
  const { data, error } = await supabase
    .from('chat_messages')
    .insert({
      user_id: userId,
      body: '',
      kind: 'voice',
      media_path: path,
      duration_seconds: Math.max(1, Math.round(durationSeconds)),
    })
    .select(MESSAGE_COLUMNS)
    .single();
  if (error) {
    // Do not leave an orphan file behind a failed message.
    await supabase.storage.from('chat-media').remove([path]).catch(() => {});
    throw error;
  }
  const row = data as MessageRow;
  const members = await fetchMembersByIds([row.user_id]);
  return rowToMessage(row, members.get(row.user_id) ?? null);
}

/** Short-lived signed URL so a voice note can be played. */
export async function getVoiceNoteUrl(mediaPath: string): Promise<string> {
  const { data, error } = await supabase.storage
    .from('chat-media')
    .createSignedUrl(mediaPath, 60 * 60);
  if (error || !data?.signedUrl) throw error ?? new Error('No signed URL');
  return data.signedUrl;
}

export async function deleteChatMessage(
  id: string,
  mediaPath?: string | null
): Promise<void> {
  const { error } = await supabase.from('chat_messages').delete().eq('id', id);
  if (error) throw error;
  if (mediaPath) {
    await supabase.storage
      .from('chat-media')
      .remove([mediaPath])
      .catch(() => {});
  }
}

export async function fetchChatReads(): Promise<ChatRead[]> {
  const { data, error } = await supabase
    .from('chat_reads')
    .select('user_id, last_read_at');
  if (error) throw error;
  return (data ?? []).map((row) => ({
    userId: row.user_id as string,
    lastReadAt: row.last_read_at as string,
  }));
}

/** Mark the group chat as read up to now (drives badge + seen-by). */
export async function markChatRead(userId: string): Promise<void> {
  const now = new Date().toISOString();
  const { error } = await supabase
    .from('chat_reads')
    .upsert(
      { user_id: userId, last_read_at: now, updated_at: now },
      { onConflict: 'user_id' }
    );
  if (error) throw error;
}

/** Messages from other people since this user last read the chat. */
export async function fetchUnreadChatCount(userId: string): Promise<number> {
  const { data: read } = await supabase
    .from('chat_reads')
    .select('last_read_at')
    .eq('user_id', userId)
    .maybeSingle();
  const cutoff = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
  let query = supabase
    .from('chat_messages')
    .select('id', { count: 'exact', head: true })
    .gt('created_at', cutoff)
    .neq('user_id', userId);
  if (read?.last_read_at) {
    query = query.gt('created_at', read.last_read_at as string);
  }
  const { count, error } = await query;
  if (error) throw error;
  return count ?? 0;
}
