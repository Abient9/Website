import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { Loader2, MessagesSquare, Mic, Pause, Play, RefreshCw, Send, Sticker, Trash2, X } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import {
  deleteChatMessage,
  fetchAllChatMembers,
  fetchChatMessages,
  fetchChatReads,
  getVoiceNoteUrl,
  markChatRead,
  sendChatMessage,
  sendStickerMessage,
  sendVoiceMessage,
  type ChatMember,
  type ChatMessage,
  type ChatRead,
} from '@/lib/chatApi';
import { UserAvatar } from './ProfilePage';
import { AdminBadge } from './Navbar';

interface ChatSectionProps {
  currentUserId: string;
  isAdmin?: boolean;
  /** Called whenever the chat is marked read, so the tab badge clears. */
  onRead?: () => void;
}

function formatTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const today = new Date();
  const sameDay = d.toDateString() === today.toDateString();
  const time = d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  if (sameDay) return time;
  return `${d.toLocaleDateString([], { month: 'short', day: 'numeric' })} · ${time}`;
}

const STICKERS = [
  '🔥', '💀', '🛡️', '⚔️', '🐉', '👾', '🤖', '💻',
  '🔐', '🕵️', '🚀', '💥', '👍', '👏', '😂', '😎',
  '🤔', '👀', '❤️', '🎯', '🏆', '⚡', '🌙', '☠️',
];

function formatDuration(totalSeconds: number): string {
  const m = Math.floor(totalSeconds / 60);
  const sec = Math.floor(totalSeconds % 60);
  return `${m}:${String(sec).padStart(2, '0')}`;
}

/** Voice-note bubble: play/pause, progress bars, duration. */
function VoiceNotePlayer({
  message,
  isOwn,
}: {
  message: ChatMessage;
  isOwn: boolean;
}) {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [playing, setPlaying] = useState(false);
  const [progress, setProgress] = useState(0);
  const [failed, setFailed] = useState(false);
  const duration = message.durationSeconds ?? 0;

  const toggle = async () => {
    const audio = audioRef.current;
    if (!audio) return;
    if (playing) {
      audio.pause();
      return;
    }
    try {
      if (!audio.src && message.mediaPath) {
        audio.src = await getVoiceNoteUrl(message.mediaPath);
      }
      await audio.play();
    } catch {
      setFailed(true);
    }
  };

  const bars = 24;
  const litBars = Math.round(progress * bars);
  return (
    <span className="flex items-center gap-2.5">
      <button
        type="button"
        onClick={() => void toggle()}
        aria-label={playing ? 'Pause voice note' : 'Play voice note'}
        className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full transition-colors ${
          isOwn ? 'bg-white text-[#50E8F4]' : 'bg-gradient-to-r from-[#50E8F4] to-[#35C4D8] text-[#001619]'
        }`}
      >
        {playing ? <Pause className="h-4 w-4" /> : <Play className="ml-0.5 h-4 w-4" />}
      </button>
      <span className="flex h-7 items-center gap-[2px]" aria-hidden="true">
        {Array.from({ length: bars }).map((_, i) => (
          <span
            key={i}
            className={`w-[3px] rounded-full transition-colors duration-300 ease-out ${
              i < litBars
                ? isOwn
                  ? 'bg-white'
                  : 'bg-[#50E8F4]'
                : isOwn
                  ? 'bg-white/40'
                  : 'bg-white/25'
            }`}
            style={{ height: `${7 + ((i * 37) % 18)}px` }}
          />
        ))}
      </span>
      <span className={`font-mono-tech text-[11px] ${isOwn ? 'text-white/85' : 'text-[#8FB8C4]'}`}>
        {failed ? 'Unavailable' : formatDuration(duration)}
      </span>
      <audio
        ref={audioRef}
        preload="none"
        onPlay={() => setPlaying(true)}
        onPause={() => setPlaying(false)}
        onEnded={() => {
          setPlaying(false);
          setProgress(0);
        }}
        onTimeUpdate={(e) => {
          const a = e.currentTarget;
          if (a.duration > 0) setProgress(a.currentTime / a.duration);
        }}
      />
    </span>
  );
}

/**
 * The one Cyber Vault group chat. Every user is in it automatically.
 * Instagram-style: avatar + name on other people's messages, and small
 * "seen by" avatars under the last message each person has read.
 */
export function ChatSection({ currentUserId, isAdmin = false, onRead }: ChatSectionProps) {
  const prefersReduced = useReducedMotion();
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [members, setMembers] = useState<ChatMember[]>([]);
  const [reads, setReads] = useState<ChatRead[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [stickersOpen, setStickersOpen] = useState(false);
  const [recording, setRecording] = useState(false);
  const [recordingStarting, setRecordingStarting] = useState(false);
  const [recordSeconds, setRecordSeconds] = useState(0);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const recordChunksRef = useRef<Blob[]>([]);
  const recordStreamRef = useRef<MediaStream | null>(null);
  const recordTimerRef = useRef<number | null>(null);
  const recordStartRef = useRef(0);
  const cancelRecordingRef = useRef(false);
  const listRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const membersRef = useRef<ChatMember[]>([]);
  membersRef.current = members;
  const readTimerRef = useRef<number | null>(null);

  const memberById = useMemo(() => {
    const map = new Map<string, ChatMember>();
    for (const m of members) map.set(m.id, m);
    return map;
  }, [members]);

  const scrollToBottom = useCallback((smooth = true) => {
    const el = listRef.current;
    if (!el) return;
    el.scrollTo({ top: el.scrollHeight, behavior: smooth && !prefersReduced ? 'smooth' : 'auto' });
  }, [prefersReduced]);

  const markRead = useCallback(() => {
    if (readTimerRef.current) window.clearTimeout(readTimerRef.current);
    readTimerRef.current = window.setTimeout(() => {
      markChatRead(currentUserId)
        .then(() => onRead?.())
        .catch(() => {
          /* badge will resync on next load */
        });
    }, 250);
  }, [currentUserId, onRead]);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [msgs, mems, rds] = await Promise.all([
        fetchChatMessages(100),
        fetchAllChatMembers(),
        fetchChatReads(),
      ]);
      setMessages(msgs);
      setMembers(mems);
      setReads(rds);
      window.setTimeout(() => scrollToBottom(false), 50);
      markRead();
    } catch {
      setError("Couldn't load the group chat. Check your connection and retry.");
    } finally {
      setLoading(false);
    }
  }, [markRead, scrollToBottom]);

  useEffect(() => {
    void load();
  }, [load]);

  // Drop messages from view the moment they pass 24 hours (the server
  // job deletes them from the database on its hourly run).
  useEffect(() => {
    const timer = window.setInterval(() => {
      const cutoff = Date.now() - 24 * 60 * 60 * 1000;
      setMessages((prev) =>
        prev.some((m) => new Date(m.createdAt).getTime() <= cutoff)
          ? prev.filter((m) => new Date(m.createdAt).getTime() > cutoff)
          : prev
      );
    }, 60_000);
    return () => window.clearInterval(timer);
  }, []);

  // Live messages + live seen-by.
  useEffect(() => {
    const channel = supabase
      .channel('cyber-vault-group-chat')
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'chat_messages' },
        (payload) => {
          const row = payload.new as {
            id: string;
            user_id: string;
            body: string;
            created_at: string;
            kind?: string | null;
            media_path?: string | null;
            duration_seconds?: number | null;
          };
          setMessages((prev) => {
            if (prev.some((m) => m.id === row.id)) return prev;
            const sender =
              membersRef.current.find((m) => m.id === row.user_id) ?? null;
            return [
              ...prev,
              {
                id: row.id,
                userId: row.user_id,
                body: row.body,
                createdAt: row.created_at,
                sender,
                kind:
                  row.kind === 'voice' || row.kind === 'sticker'
                    ? row.kind
                    : 'text',
                mediaPath: row.media_path ?? null,
                durationSeconds: row.duration_seconds ?? null,
              },
            ];
          });
          // A new member may have joined since load — refresh the roster.
          if (!membersRef.current.some((m) => m.id === row.user_id)) {
            fetchAllChatMembers().then(setMembers).catch(() => {});
          }
          window.setTimeout(() => scrollToBottom(true), 60);
          markRead();
        }
      )
      .on(
        'postgres_changes',
        { event: 'DELETE', schema: 'public', table: 'chat_messages' },
        (payload) => {
          const old = payload.old as { id?: string };
          if (old.id) {
            setMessages((prev) => prev.filter((m) => m.id !== old.id));
          }
        }
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'chat_reads' },
        (payload) => {
          const row = payload.new as { user_id?: string; last_read_at?: string };
          if (!row.user_id || !row.last_read_at) return;
          setReads((prev) => {
            const next = prev.filter((r) => r.userId !== row.user_id);
            next.push({ userId: row.user_id as string, lastReadAt: row.last_read_at as string });
            return next;
          });
        }
      )
      .subscribe();
    return () => {
      void supabase.removeChannel(channel);
    };
  }, [markRead, scrollToBottom]);

  // Seen-by: each reader's avatar sits under the LAST message they read
  // (Instagram style), not under every message.
  const seenByMessageId = useMemo(() => {
    const map = new Map<string, ChatMember[]>();
    if (messages.length === 0) return map;
    for (const read of reads) {
      if (read.userId === currentUserId) continue;
      const member = memberById.get(read.userId);
      if (!member) continue;
      let lastSeen: ChatMessage | null = null;
      for (const m of messages) {
        if (m.createdAt <= read.lastReadAt) lastSeen = m;
        else break;
      }
      if (!lastSeen || lastSeen.userId === read.userId) continue;
      const list = map.get(lastSeen.id) ?? [];
      list.push(member);
      map.set(lastSeen.id, list);
    }
    return map;
  }, [messages, reads, memberById, currentUserId]);

  const handleSend = async () => {
    const body = input.trim();
    if (!body || sending) return;
    setSending(true);
    setInput('');
    try {
      const sent = await sendChatMessage(currentUserId, body);
      setMessages((prev) =>
        prev.some((m) => m.id === sent.id) ? prev : [...prev, sent]
      );
      window.setTimeout(() => scrollToBottom(true), 60);
      markRead();
    } catch {
      setInput(body);
      setError("Couldn't send that message. Try again.");
    } finally {
      setSending(false);
      inputRef.current?.focus();
    }
  };

  const handleSendSticker = async (sticker: string) => {
    setStickersOpen(false);
    try {
      const sent = await sendStickerMessage(currentUserId, sticker);
      setMessages((prev) =>
        prev.some((m) => m.id === sent.id) ? prev : [...prev, sent]
      );
      window.setTimeout(() => scrollToBottom(true), 60);
      markRead();
    } catch {
      setError("Couldn't send that sticker. Try again.");
    }
  };

  const stopRecordingTracks = () => {
    recordStreamRef.current?.getTracks().forEach((t) => t.stop());
    recordStreamRef.current = null;
    if (recordTimerRef.current) window.clearInterval(recordTimerRef.current);
    recordTimerRef.current = null;
    setRecording(false);
    setRecordSeconds(0);
  };

  const startRecording = async () => {
    if (recording || recordingStarting || sending) return;
    setRecordingStarting(true);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      recordStreamRef.current = stream;
      const recorder = new MediaRecorder(stream);
      recorderRef.current = recorder;
      recordChunksRef.current = [];
      cancelRecordingRef.current = false;
      recorder.ondataavailable = (e) => {
        if (e.data.size > 0) recordChunksRef.current.push(e.data);
      };
      recorder.onstop = () => {
        const seconds = (Date.now() - recordStartRef.current) / 1000;
        const blob = new Blob(recordChunksRef.current, {
          type: recorder.mimeType || 'audio/webm',
        });
        const cancelled = cancelRecordingRef.current;
        stopRecordingTracks();
        if (cancelled || blob.size === 0 || seconds < 0.5) return;
        setSending(true);
        sendVoiceMessage(currentUserId, blob, seconds)
          .then((sent) => {
            setMessages((prev) =>
              prev.some((m) => m.id === sent.id) ? prev : [...prev, sent]
            );
            window.setTimeout(() => scrollToBottom(true), 60);
            markRead();
          })
          .catch(() => setError("Couldn't send that voice note. Try again."))
          .finally(() => setSending(false));
      };
      recordStartRef.current = Date.now();
      recorder.start();
      setRecordingStarting(false);
      setRecording(true);
      setRecordSeconds(0);
      recordTimerRef.current = window.setInterval(() => {
        const secs = Math.floor((Date.now() - recordStartRef.current) / 1000);
        setRecordSeconds(secs);
        if (secs >= 120) recorderRef.current?.stop();
      }, 250);
    } catch {
      setRecordingStarting(false);
      setError('Microphone access was blocked. Allow it in the browser to send voice notes.');
    }
  };

  const handleDelete = async (id: string) => {
    setMessages((prev) => prev.filter((m) => m.id !== id));
    try {
      const target = messages.find((m) => m.id === id);
      await deleteChatMessage(id, target?.mediaPath);
    } catch {
      setError("Couldn't delete that message.");
      void load();
    }
  };

  return (
    <div className="mx-auto max-w-3xl px-4 pb-32 pt-24 sm:px-6 sm:pb-16 sm:pt-28">
      <span className="flex items-center gap-2 font-mono-tech text-[11px] tracking-[0.12em] text-[#50E8F4]">
        <MessagesSquare className="h-3.5 w-3.5" aria-hidden="true" />
        GROUP CHAT
      </span>
      <h1 className="mt-2 font-display text-2xl font-semibold tracking-[-0.02em] text-[#C7F8FE] sm:text-3xl">
        Cyber Vault Chat
      </h1>
      <p className="mt-2 text-sm text-[#8FB8C4]">
        Everyone on Cyber Vault is in this chat automatically. Messages
        delete themselves after 24 hours.
      </p>

      <div className="mt-6 flex h-[68dvh] min-h-[440px] flex-col overflow-hidden rounded-2xl border border-[#50E8F4]/10 bg-[#001619]">
        {/* Members bar */}
        <div className="flex items-center gap-3 border-b border-[#50E8F4]/10 px-4 py-3">
          <div className="flex -space-x-2">
            {members.slice(0, 6).map((m) => (
              <span key={m.id} title={m.name} className="rounded-full ring-2 ring-[#001619]">
                <UserAvatar profile={{ name: m.name, avatarUrl: m.avatarUrl }} size={28} />
              </span>
            ))}
          </div>
          <p className="truncate text-sm text-[#C7F8FE]">
            <span className="font-semibold text-[#C7F8FE]">{members.length}</span>{' '}
            {members.length === 1 ? 'member' : 'members'}
            {members.length > 0 && (
              <span className="text-[#8FB8C4]">
                {' · '}
                {members.map((m) => m.name).join(', ')}
              </span>
            )}
          </p>
        </div>

        {/* Messages */}
        <div ref={listRef} className="flex-1 space-y-1 overflow-y-auto p-4">
          {loading ? (
            <div className="flex h-full items-center justify-center">
              <Loader2 className="h-6 w-6 animate-spin text-[#50E8F4]" />
            </div>
          ) : error && messages.length === 0 ? (
            <div className="flex h-full flex-col items-center justify-center gap-3 text-center">
              <p className="text-sm text-[#50E8F4]">{error}</p>
              <button
                type="button"
                onClick={() => void load()}
                className="btn-tactile inline-flex items-center gap-2 rounded-full border border-[#50E8F4]/15 bg-[#00202A] px-4 py-2 font-mono-tech text-xs text-[#C7F8FE]"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                Retry
              </button>
            </div>
          ) : messages.length === 0 ? (
            <div className="flex h-full flex-col items-center justify-center gap-2 text-center">
              <MessagesSquare className="h-8 w-8 text-[#4E7684]" aria-hidden="true" />
              <p className="text-sm text-[#8FB8C4]">
                No messages yet. Say hello to the group.
              </p>
            </div>
          ) : (
            <AnimatePresence initial={false}>
              {messages.map((m, i) => {
                const isOwn = m.userId === currentUserId;
                const sender = m.sender ?? memberById.get(m.userId) ?? null;
                const prev = messages[i - 1];
                const showHeader =
                  !isOwn && (!prev || prev.userId !== m.userId);
                const seenBy = seenByMessageId.get(m.id) ?? [];
                return (
                  <motion.div
                    key={m.id}
                    initial={{ opacity: 0, y: prefersReduced ? 0 : 8 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0 }}
                    transition={{ duration: prefersReduced ? 0.12 : 0.24, ease: [0.23, 1, 0.32, 1] }}
                    className={showHeader ? 'pt-3' : 'pt-0.5'}
                  >
                    <div className={`flex items-end gap-2 ${isOwn ? 'justify-end' : 'justify-start'}`}>
                      {!isOwn && (
                        <span className="w-7 shrink-0">
                          {showHeader && sender && (
                            <UserAvatar
                              profile={{ name: sender.name, avatarUrl: sender.avatarUrl }}
                              size={28}
                            />
                          )}
                        </span>
                      )}
                      <div className={`group max-w-[78%] sm:max-w-[68%] ${isOwn ? 'text-right' : ''}`}>
                        {showHeader && sender && (
                          <p className="mb-1 flex items-center gap-1.5 pl-1 text-left text-xs font-semibold text-[#C7F8FE]">
                            {sender.name}
                            {sender.role === 'admin' && <AdminBadge />}
                          </p>
                        )}
                        <div
                          className={`relative inline-block rounded-2xl px-3.5 py-2.5 text-left ${
                            m.kind === 'sticker'
                              ? 'bg-transparent px-1 py-1 text-[#C7F8FE]'
                              : isOwn
                                ? 'rounded-br-md bg-gradient-to-r from-[#50E8F4] to-[#35C4D8] text-[#001619]'
                                : 'rounded-bl-md border border-[#50E8F4]/10 bg-[#00202A] text-[#C7F8FE]'
                          }`}
                        >
                          {m.kind === 'voice' ? (
                            <VoiceNotePlayer message={m} isOwn={isOwn} />
                          ) : m.kind === 'sticker' ? (
                            <span className="block text-6xl leading-none" role="img" aria-label="Sticker">
                              {m.body}
                            </span>
                          ) : (
                            <p dir="auto" className="whitespace-pre-wrap break-words text-sm leading-relaxed">
                              {m.body}
                            </p>
                          )}
                          <p
                            className={`mt-1 text-right font-mono-tech text-[10px] ${
                              isOwn ? 'text-white/70' : 'text-[#4E7684]'
                            }`}
                          >
                            {formatTime(m.createdAt)}
                          </p>
                          {(isOwn || isAdmin) && (
                            <button
                              type="button"
                              onClick={() => void handleDelete(m.id)}
                              aria-label="Delete message"
                              title="Delete message"
                              className={`absolute -top-2 ${
                                isOwn ? '-left-2' : '-right-2'
                              } hidden h-6 w-6 items-center justify-center rounded-full border border-[#50E8F4]/15 bg-[#001619] text-[#8FB8C4] shadow-lg transition-colors hover:text-[#50E8F4] group-hover:flex`}
                            >
                              <Trash2 className="h-3 w-3" />
                            </button>
                          )}
                        </div>
                      </div>
                    </div>

                    {/* Seen by — Instagram style avatar stack */}
                    {seenBy.length > 0 && (
                      <motion.div
                        initial={{ opacity: 0 }}
                        animate={{ opacity: 1 }}
                        transition={{ duration: 0.3, ease: 'easeOut' }}
                        className={`mt-1 flex items-center gap-1.5 ${
                          isOwn ? 'justify-end pr-1' : 'justify-start pl-10'
                        }`}
                        title={`Seen by ${seenBy.map((s) => s.name).join(', ')}`}
                      >
                        <span className="flex -space-x-1.5">
                          {seenBy.slice(0, 5).map((s) => (
                            <span key={s.id} className="rounded-full ring-2 ring-[#001619]">
                              <UserAvatar
                                profile={{ name: s.name, avatarUrl: s.avatarUrl }}
                                size={16}
                              />
                            </span>
                          ))}
                        </span>
                        <span className="font-mono-tech text-[10px] text-[#4E7684]">
                          Seen by {seenBy.map((s) => s.name).join(', ')}
                        </span>
                      </motion.div>
                    )}
                  </motion.div>
                );
              })}
            </AnimatePresence>
          )}
        </div>

        {error && messages.length > 0 && (
          <p role="alert" className="border-t border-[#50E8F4]/25 bg-[#50E8F4]/10 px-4 py-2 text-xs text-[#C7F8FE]">
            {error}
          </p>
        )}

        {/* Composer */}
        <div className="relative border-t border-[#50E8F4]/10 p-3">
          <AnimatePresence>
            {stickersOpen && (
              <motion.div
                initial={prefersReduced ? { opacity: 0 } : { opacity: 0, y: 10, scale: 0.96 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={prefersReduced ? { opacity: 0 } : { opacity: 0, y: 8, scale: 0.97 }}
                transition={{ duration: 0.18, ease: 'easeOut' }}
                className="absolute bottom-full left-3 z-20 mb-2 grid grid-cols-6 gap-1 sm:grid-cols-8 rounded-2xl border border-white/12 bg-[#00202A] p-2 shadow-2xl"
                role="menu"
                aria-label="Stickers"
              >
                {STICKERS.map((sticker) => (
                  <button
                    key={sticker}
                    type="button"
                    onClick={() => void handleSendSticker(sticker)}
                    aria-label={`Send sticker ${sticker}`}
                    className="flex h-11 w-11 items-center justify-center rounded-xl text-2xl transition-transform duration-200 ease-out hover:scale-110 hover:bg-white/[0.06]"
                  >
                    {sticker}
                  </button>
                ))}
              </motion.div>
            )}
          </AnimatePresence>

          {recording || recordingStarting ? (
            <motion.div
              initial={{ opacity: 0, y: prefersReduced ? 0 : 6 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.22, ease: [0.23, 1, 0.32, 1] }}
              className="flex min-h-[44px] items-center gap-3"
              role="status"
              aria-label={recordingStarting ? 'Starting microphone' : 'Recording voice note'}
            >
              <span className="relative flex h-3 w-3 shrink-0">
                <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-[#50E8F4] opacity-70" />
                <span className="relative inline-flex h-3 w-3 rounded-full bg-[#50E8F4]" />
              </span>
              <span className="w-10 shrink-0 font-mono-tech text-sm tabular-nums text-[#C7F8FE]">
                {formatDuration(recordSeconds)}
              </span>
              <span className="flex h-8 flex-1 items-center gap-[3px] overflow-hidden" aria-hidden="true">
                {Array.from({ length: 28 }).map((_, i) => (
                  <motion.span
                    key={i}
                    animate={
                      prefersReduced || recordingStarting
                        ? { scaleY: 0.35 }
                        : { scaleY: [0.3, 1, 0.45, 0.85, 0.3] }
                    }
                    transition={{
                      duration: 1.1,
                      repeat: Infinity,
                      ease: 'easeInOut',
                      delay: (i % 7) * 0.09,
                    }}
                    className="h-6 w-[3px] shrink-0 origin-center rounded-full bg-[#50E8F4]"
                  />
                ))}
              </span>
              <span className="hidden shrink-0 text-sm text-[#8FB8C4] sm:block">
                {recordingStarting ? 'Starting microphone…' : 'Recording…'}
              </span>
              <button
                type="button"
                onClick={() => {
                  cancelRecordingRef.current = true;
                  recorderRef.current?.stop();
                }}
                aria-label="Cancel voice note"
                title="Cancel"
                className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-[#50E8F4]/15 bg-[#00202A] text-[#8FB8C4] transition-colors hover:text-[#C7F8FE]"
              >
                <X className="h-4 w-4" />
              </button>
              <motion.button
                type="button"
                onClick={() => recorderRef.current?.stop()}
                aria-label="Send voice note"
                title="Send voice note"
                whileTap={prefersReduced ? undefined : { scale: 0.94 }}
                className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#50E8F4] text-[#001619] shadow-[0_0_16px_rgba(80,232,244,0.35)] transition-colors hover:bg-[#50E8F4]"
              >
                <Send className="h-4 w-4" />
              </motion.button>
            </motion.div>
          ) : (
            <div className="flex min-h-[44px] items-end gap-2">
              <button
                type="button"
                onClick={() => setStickersOpen((v) => !v)}
                aria-label="Stickers"
                aria-expanded={stickersOpen}
                title="Stickers"
                className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border transition-colors ${
                  stickersOpen
                    ? 'border-[#50E8F4]/60 bg-[#50E8F4]/15 text-[#50E8F4]'
                    : 'border-white/12 bg-[#00202A] text-[#8FB8C4] hover:text-[#C7F8FE]'
                }`}
              >
                <Sticker className="h-4.5 w-4.5" />
              </button>
              <textarea
                ref={inputRef}
                dir="auto"
                rows={1}
                value={input}
                maxLength={1000}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault();
                    void handleSend();
                  }
                }}
                placeholder="Message the group…"
                aria-label="Message the group"
                className="max-h-28 min-h-[44px] flex-1 resize-none rounded-xl border border-white/12 bg-[#001619] px-3.5 py-2.5 text-sm text-[#C7F8FE] placeholder-[#4E7684] transition-shadow duration-200 focus:border-[#50E8F4]/60 focus:shadow-[0_0_0_3px_rgba(80,232,244,0.18)] focus:outline-none"
              />
              {input.trim() ? (
                <motion.button
                  type="button"
                  onClick={() => void handleSend()}
                  disabled={sending}
                  aria-label="Send message"
                  whileHover={prefersReduced ? undefined : { scale: 1.04 }}
                  whileTap={prefersReduced ? undefined : { scale: 0.94 }}
                  transition={{ type: 'spring', stiffness: 420, damping: 20 }}
                  className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#50E8F4] text-[#001619] shadow-[0_0_16px_rgba(80,232,244,0.35)] transition-colors hover:bg-[#50E8F4] disabled:cursor-not-allowed disabled:opacity-40"
                >
                  {sending ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Send className="h-4 w-4" />
                  )}
                </motion.button>
              ) : (
                <motion.button
                  type="button"
                  onClick={() => void startRecording()}
                  disabled={sending}
                  aria-label="Record voice note"
                  title="Record voice note"
                  whileHover={prefersReduced ? undefined : { scale: 1.04 }}
                  whileTap={prefersReduced ? undefined : { scale: 0.94 }}
                  transition={{ type: 'spring', stiffness: 420, damping: 20 }}
                  className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#50E8F4] text-[#001619] shadow-[0_0_16px_rgba(80,232,244,0.35)] transition-colors hover:bg-[#50E8F4] disabled:cursor-not-allowed disabled:opacity-40"
                >
                  {sending ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Mic className="h-4 w-4" />
                  )}
                </motion.button>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
