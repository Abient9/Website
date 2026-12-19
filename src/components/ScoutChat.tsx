import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  ChevronDown,
  Trash2,
  Send,
  Mic,
  MicOff,
  Copy,
  Check,
  RotateCcw,
} from 'lucide-react';
import { ScoutLogo } from '@/components/ScoutLogo';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { askScout, type ScoutTurn } from '@/lib/scoutApi';
import { playClose, playOpen } from '@/lib/sfx';

interface ChatMessage {
  id: string;
  role: 'user' | 'model';
  text: string;
  error?: boolean;
  retryable?: boolean;
  failedPrompt?: string;
}

interface ScoutChatProps {
  currentTab: string;
}

const SESSION_KEY = 'cybervault-scout-chat-v1';

const STARTER_CHIPS = [
  'How do I add a book?',
  'Explain SQL injection simply',
  'Roman Urdu mein batao: XSS kya hai?',
];

// Safe inline markdown renderer (bold + inline code)
function renderInline(text: string): React.ReactNode[] {
  const parts = text.split(/(\*\*[^*]+\*\*|`[^`]+`)/g);
  return parts.map((part, i) => {
    if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
      return (
        <strong key={i} className="font-semibold text-ink">
          {part.slice(2, -2)}
        </strong>
      );
    }
    if (part.startsWith('`') && part.endsWith('`') && part.length > 2) {
      return (
        <code
          key={i}
          className="rounded bg-black/50 px-1.5 py-0.5 font-mono-tech text-[11px] text-ink"
        >
          {part.slice(1, -1)}
        </code>
      );
    }
    return <React.Fragment key={i}>{part}</React.Fragment>;
  });
}

function CodeBlock({ code }: { code: string }) {
  const [copied, setCopied] = useState(false);
  const handleCopy = () => {
    navigator.clipboard?.writeText(code);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1500);
  };
  return (
    <div className="my-2 overflow-hidden rounded-xl border border-accent/10 bg-void">
      <div className="flex items-center justify-end border-b border-white/[0.06] px-2.5 py-1">
        <button
          type="button"
          onClick={handleCopy}
          aria-label="Copy code"
          className="flex items-center gap-1 font-mono-tech text-[10px] text-muted hover:text-ink"
        >
          {copied ? (
            <>
              <Check className="h-3 w-3 text-emerald-400" />
              <span>Copied</span>
            </>
          ) : (
            <>
              <Copy className="h-3 w-3" />
              <span>Copy</span>
            </>
          )}
        </button>
      </div>
      <pre
        dir="ltr"
        className="overflow-x-auto p-3 font-mono-tech text-[11px] leading-relaxed text-ink"
      >
        <code>{code}</code>
      </pre>
    </div>
  );
}

function SafeMarkdown({ text }: { text: string }) {
  const blocks = text.split(/(```[\s\S]*?```)/g);
  return (
    <div
      dir="auto"
      style={{
        fontFamily: "'Manrope', 'Noto Naskh Arabic', sans-serif",
        lineHeight: 1.7,
      }}
      className="space-y-1.5 text-[13px] break-words"
    >
      {blocks.map((block, idx) => {
        if (block.startsWith('```') && block.endsWith('```')) {
          const inner = block.slice(3, -3).replace(/^[a-zA-Z0-9_-]*\n/, '');
          return <CodeBlock key={idx} code={inner.trim()} />;
        }
        const lines = block.split('\n');
        return (
          <div key={idx} className="space-y-1">
            {lines.map((line, lineIdx) => {
              const trimmed = line.trim();
              if (!trimmed) return <div key={lineIdx} className="h-1" />;
              if (trimmed.startsWith('- ') || trimmed.startsWith('* ')) {
                return (
                  <div key={lineIdx} className="flex gap-2">
                    <span className="text-accent">•</span>
                    <span>{renderInline(trimmed.slice(2))}</span>
                  </div>
                );
              }
              return <p key={lineIdx}>{renderInline(line)}</p>;
            })}
          </div>
        );
      })}
    </div>
  );
}

interface SpeechRecognitionLike {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
}

function getSpeechRecognitionCtor(): (new () => SpeechRecognitionLike) | null {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as {
    SpeechRecognition?: new () => SpeechRecognitionLike;
    webkitSpeechRecognition?: new () => SpeechRecognitionLike;
  };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

export function ScoutChat({ currentTab }: ScoutChatProps) {
  const prefersReduced = useReducedMotion();
  const [open, setOpen] = useState(false);
  const [messages, setMessages] = useState<ChatMessage[]>(() => {
    try {
      const raw = sessionStorage.getItem(SESSION_KEY);
      return raw ? JSON.parse(raw) : [];
    } catch {
      return [];
    }
  });
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [typingText, setTypingText] = useState<string | null>(null);
  const [confirmClearOpen, setConfirmClearOpen] = useState(false);
  const DEFAULT_PANEL = { w: 370, h: 520 };
  const [panelSize, setPanelSize] = useState(DEFAULT_PANEL);
  const [panelPos, setPanelPos] = useState({ x: 0, y: 0 });
  const dragRef = useRef<{ mode: 'move' | 'resize'; startX: number; startY: number; pos: { x: number; y: number }; size: { w: number; h: number } } | null>(null);

  const closePanel = () => {
    playClose();
    setOpen(false);
    // After the shrink-back-into-the-logo exit, reset to the home spot.
    window.setTimeout(() => {
      setPanelPos({ x: 0, y: 0 });
      setPanelSize(DEFAULT_PANEL);
    }, 380);
  };

  const startPanelGesture = (mode: 'move' | 'resize') => (e: React.PointerEvent) => {
    if ((e.target as HTMLElement).closest('button')) return;
    e.preventDefault();
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    dragRef.current = { mode, startX: e.clientX, startY: e.clientY, pos: panelPos, size: panelSize };
  };
  const movePanelGesture = (e: React.PointerEvent) => {
    const d = dragRef.current;
    if (!d) return;
    const dx = e.clientX - d.startX;
    const dy = e.clientY - d.startY;
    if (d.mode === 'move') {
      setPanelPos({
        x: Math.min(40, Math.max(-(window.innerWidth - 120), d.pos.x + dx)),
        y: Math.min(40, Math.max(-(window.innerHeight - 120), d.pos.y + dy)),
      });
    } else {
      // Top-left corner handle: dragging up/left grows the panel.
      setPanelSize({
        w: Math.min(window.innerWidth - 16, Math.max(300, d.size.w - dx)),
        h: Math.min(window.innerHeight - 16, Math.max(380, d.size.h - dy)),
      });
    }
  };
  const endPanelGesture = () => { dragRef.current = null; };
  const [dismissedConfirmId, setDismissedConfirmId] = useState<string | null>(null);

  // Hero "Ask Scout" button opens the panel.
  useEffect(() => {
    const openScout = () => { setOpen(true); playOpen(); };
    window.addEventListener('cyber-vault:open-scout', openScout);
    return () => window.removeEventListener('cyber-vault:open-scout', openScout);
  }, []);

  // When Scout asks for a confirmation phrase, show Confirm/Cancel
  // buttons in the chat instead of making the user type it.
  const lastModelMsg = [...messages].reverse().find((m) => m.role === 'model' && !m.error);
  const confirmPhrase = (() => {
    if (!lastModelMsg || loading || typingText !== null) return null;
    if (dismissedConfirmId === lastModelMsg.id) return null;
    const t = lastModelMsg.text.toLowerCase();
    if (t.includes('confirm clear chat')) return 'confirm clear chat';
    if (t.includes('confirm reset')) return 'confirm reset';
    if (t.includes('confirm delete')) return 'confirm delete';
    return null;
  })();
  // Bumped when the chat is cleared, so a reply that was still in flight
  // (or still "typing") cannot reappear after the user deleted the chat.
  const chatGenerationRef = useRef(0);
  const typingTimerRef = useRef<number | null>(null);

  // Voice state
  const speechSupported = Boolean(getSpeechRecognitionCtor());
  const [voiceLang, setVoiceLang] = useState<'en-US' | 'ur-PK'>('en-US');
  const [listening, setListening] = useState(false);
  const [voiceNotice, setVoiceNotice] = useState<string | null>(null);
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);

  const buttonRef = useRef<HTMLButtonElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const listEndRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    try {
      sessionStorage.setItem(SESSION_KEY, JSON.stringify(messages));
    } catch {
      // ignore
    }
  }, [messages]);

  useEffect(() => {
    listEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, loading, typingText]);

  // Focus management & Escape key
  useEffect(() => {
    if (open) {
      window.setTimeout(() => inputRef.current?.focus(), 60);
      const onKeyDown = (e: KeyboardEvent) => {
        if (e.key === 'Escape') {
          closePanel();
        }
      };
      window.addEventListener('keydown', onKeyDown);
      return () => window.removeEventListener('keydown', onKeyDown);
    } else {
      // Release mic when panel closes
      if (recognitionRef.current) {
        try {
          recognitionRef.current.abort();
        } catch {
          // ignore
        }
        recognitionRef.current = null;
      }
      setListening(false);
      buttonRef.current?.focus();
    }
  }, [open]);

  const stopListening = () => {
    if (recognitionRef.current) {
      try {
        recognitionRef.current.stop();
      } catch {
        // ignore
      }
    }
    setListening(false);
  };

  const toggleVoice = () => {
    setVoiceNotice(null);
    if (listening) {
      stopListening();
      return;
    }

    const Ctor = getSpeechRecognitionCtor();
    if (!Ctor) return;

    try {
      const rec = new Ctor();
      rec.lang = voiceLang;
      rec.interimResults = false;
      rec.continuous = false;

      rec.onresult = (event) => {
        const transcript = event.results?.[0]?.[0]?.transcript ?? '';
        if (transcript.trim()) {
          setInput((prev) => (prev ? `${prev} ${transcript}` : transcript));
        }
      };

      rec.onerror = (event) => {
        setListening(false);
        switch (event.error) {
          case 'not-allowed':
          case 'service-not-allowed':
            setVoiceNotice('Please allow microphone access in the browser address bar');
            break;
          case 'no-speech':
            setVoiceNotice("I didn't hear anything, try again");
            break;
          case 'audio-capture':
            setVoiceNotice('No microphone found');
            break;
          case 'network':
            setVoiceNotice('Voice needs an internet connection');
            break;
          case 'aborted':
            break;
          default:
            setVoiceNotice('Voice input failed. Please try again.');
        }
      };

      rec.onend = () => {
        setListening(false);
      };

      recognitionRef.current = rec;
      setListening(true);
      rec.start();
    } catch {
      setListening(false);
      setVoiceNotice('Voice input failed. Please try again.');
    }
  };

  const sendMessage = async (rawText: string) => {
    const text = rawText.trim();
    if (!text || loading) return;

    setVoiceNotice(null);
    const userMsg: ChatMessage = {
      id: crypto.randomUUID(),
      role: 'user',
      text,
    };

    const historyTurns: ScoutTurn[] = messages
      .filter((m) => !m.error)
      .slice(-10)
      .map((m) => ({ role: m.role, text: m.text }));

    setMessages((prev) => [...prev, userMsg]);
    setInput('');
    setLoading(true);
    const generation = chatGenerationRef.current;

    const res = await askScout(text, historyTurns, currentTab);
    if (generation !== chatGenerationRef.current) return; // chat was cleared
    setLoading(false);

    if (res.error || !res.reply) {
      setMessages((prev) => [
        ...prev,
        {
          id: crypto.randomUUID(),
          role: 'model',
          text: res.error ?? "Scout isn't available right now.",
          error: true,
          retryable: res.retryable ?? true,
          failedPrompt: text,
        },
      ]);
      return;
    }

    // Short gradual typing effect
    const fullReply = res.reply;
    setTypingText('');
    const step = Math.max(4, Math.ceil(fullReply.length / 22));
    let idx = 0;
    const timer = window.setInterval(() => {
      if (generation !== chatGenerationRef.current) {
        window.clearInterval(timer);
        return;
      }
      idx = Math.min(fullReply.length, idx + step);
      setTypingText(fullReply.slice(0, idx));
      if (idx >= fullReply.length) {
        window.clearInterval(timer);
        typingTimerRef.current = null;
        setTypingText(null);
        setMessages((prev) => [
          ...prev,
          { id: crypto.randomUUID(), role: 'model', text: fullReply },
        ]);
      }
    }, 18);
    typingTimerRef.current = timer;
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      sendMessage(input);
    }
  };

  // Trash button only ASKS. The chat is deleted solely from the modal's
  // Delete button (confirmClearChat) — never instantly.
  const handleClear = () => {
    if (messages.length === 0 && !loading && typingText === null) return;
    setConfirmClearOpen(true);
  };

  const confirmClearChat = () => {
    chatGenerationRef.current += 1;
    if (typingTimerRef.current) {
      window.clearInterval(typingTimerRef.current);
      typingTimerRef.current = null;
    }
    setMessages([]);
    setTypingText(null);
    setLoading(false);
    setVoiceNotice(null);
    sessionStorage.removeItem(SESSION_KEY);
    setConfirmClearOpen(false);
  };

  const content = (
    <>
      {/* Floating Button — still at rest (no bobbing/pulsing); it only
          scales and glows on hover/press. */}
      {!open && (
        <motion.button
          ref={buttonRef}
          type="button"
          onClick={() => { setOpen(true); playOpen(); }}
          aria-label="Open Scout AI assistant"
          data-sfx="own"
          initial={prefersReduced ? { opacity: 0 } : { opacity: 0, scale: 0.6, y: 16 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          whileHover={
            prefersReduced
              ? undefined
              : { scale: 1.07, boxShadow: '0 0 0 6px color-mix(in srgb, var(--color-accent) 18%, transparent), 0 0 42px color-mix(in srgb, var(--color-accent) 65%, transparent)' }
          }
          whileTap={prefersReduced ? undefined : { scale: 0.94 }}
          transition={
            prefersReduced
              ? { duration: 0.12 }
              : { type: 'spring', stiffness: 380, damping: 22 }
          }
          className="fixed bottom-5 right-5 z-[70] flex h-14 w-14 items-center justify-center overflow-hidden rounded-full border border-accent/50 bg-void text-ink shadow-[0_0_24px_color-mix(in_srgb,var(--color-accent)_35%,transparent)] focus:outline-none focus:ring-2 focus:ring-accent"
        >
          <ScoutLogo className="relative h-full w-full text-accent" />
        </motion.button>
      )}

      {/* Chat Panel — grows from its bottom-right corner, exits faster. */}
      <AnimatePresence>
      {open && (
        <motion.section
          role="dialog"
          aria-label="Scout AI Assistant"
          initial={prefersReduced ? { opacity: 0 } : { opacity: 0, scale: 0.55, x: panelPos.x, y: panelPos.y + 30 }}
          animate={{ opacity: 1, scale: 1, x: panelPos.x, y: panelPos.y }}
          exit={
            prefersReduced
              ? { opacity: 0, transition: { duration: 0.12 } }
              : { opacity: 0, scale: 0.12, x: 0, y: 0, borderRadius: 999, transition: { duration: 0.34, ease: [0.32, 0.72, 0, 1] } }
          }
          transition={
            prefersReduced
              ? { duration: 0.12 }
              : { type: 'spring', stiffness: 330, damping: 27, mass: 0.9 }
          }
          style={{
            transformOrigin: 'bottom right',
            width: `min(${panelSize.w}px, calc(100vw - 16px))`,
            height: `min(${panelSize.h}px, calc(100dvh - 16px))`,
          }}
          className="fixed bottom-2 right-2 z-[75] flex flex-col overflow-hidden rounded-2xl border border-accent/15 bg-void/95 shadow-2xl sm:bottom-5 sm:right-5"
        >
          {/* Animated red shimmer across the top edge */}
          {!prefersReduced && (
            <motion.div
              aria-hidden="true"
              initial={{ x: '-100%' }}
              animate={{ x: '100%' }}
              transition={{ duration: 1.1, ease: 'easeInOut', delay: 0.15 }}
              className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-accent to-transparent"
            />
          )}
          {/* Resize handle — top-left corner, like a Windows window */}
          <div
            role="separator"
            aria-label="Resize Scout chat"
            title="Drag to resize"
            onPointerDown={startPanelGesture('resize')}
            onPointerMove={movePanelGesture}
            onPointerUp={endPanelGesture}
            className="absolute left-0 top-0 z-20 h-6 w-6 cursor-nwse-resize touch-none rounded-br-2xl border-b border-r border-accent/10 bg-white/[0.03] transition-colors hover:border-accent/50 hover:bg-accent/15"
          />
          {/* Header — drag to move the panel anywhere */}
          <div
            onPointerDown={startPanelGesture('move')}
            onPointerMove={movePanelGesture}
            onPointerUp={endPanelGesture}
            className="flex cursor-grab touch-none select-none items-center justify-between border-b border-accent/10 px-4 py-3 active:cursor-grabbing"
          >
            <div className="flex items-center gap-2.5">
              <motion.div
                initial={prefersReduced ? undefined : { scale: 0.6, rotate: -10, opacity: 0 }}
                animate={{ scale: 1, rotate: 0, opacity: 1 }}
                transition={
                  prefersReduced
                    ? undefined
                    : { type: 'spring', stiffness: 400, damping: 18, delay: 0.08 }
                }
                className="flex h-8 w-8 items-center justify-center overflow-hidden rounded-lg border border-accent/35 bg-accent/15 shadow-[0_0_16px_color-mix(in_srgb,var(--color-accent)_35%,transparent)]"
              >
                <ScoutLogo className="h-full w-full text-accent" />
              </motion.div>
              <div>
                <div className="flex items-center gap-2">
                  <h2 className="font-display text-sm font-semibold text-ink">
                    Scout
                  </h2>
                  <motion.span
                    animate={
                      prefersReduced
                        ? undefined
                        : { scale: [1, 1.35, 1], opacity: [1, 0.65, 1] }
                    }
                    transition={{ duration: 1.8, repeat: Infinity, ease: 'easeInOut' }}
                    className="h-2 w-2 rounded-full bg-emerald-400"
                    title="Online"
                  />
                </div>
                <p className="font-mono-tech text-[10px] text-muted-2">
                  Cyber Vault Helper
                </p>
              </div>
            </div>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={handleClear}
                aria-label="Clear chat"
                title="Clear chat"
                className="rounded-lg p-1.5 text-muted hover:bg-ink/5 hover:text-ink"
              >
                <Trash2 className="h-4 w-4" />
              </button>
            </div>
          </div>

          {/* Messages */}
          <div className="flex-1 space-y-3 overflow-y-auto p-4">
            {messages.length === 0 && !loading && (
              <div className="space-y-3 pt-4 text-center">
                <motion.div
                  initial={prefersReduced ? { opacity: 0 } : { opacity: 0, scale: 0.7, y: 10 }}
                  animate={{ opacity: 1, scale: 1, y: 0 }}
                  transition={
                    prefersReduced
                      ? { duration: 0.12 }
                      : { type: 'spring', stiffness: 300, damping: 19, delay: 0.1 }
                  }
                  className="relative mx-auto h-16 w-16"
                >
                  {!prefersReduced && (
                    <motion.span
                      aria-hidden="true"
                      animate={{ scale: [1, 1.18, 1], opacity: [0.5, 0.15, 0.5] }}
                      transition={{ duration: 2.4, repeat: Infinity, ease: 'easeInOut' }}
                      className="absolute inset-0 rounded-full border border-accent/60"
                    />
                  )}
                  <span className="block h-full w-full overflow-hidden rounded-full border border-accent/50 shadow-[0_0_28px_color-mix(in_srgb,var(--color-accent)_40%,transparent)]">
                    <ScoutLogo className="h-full w-full text-accent" />
                  </span>
                </motion.div>
                <motion.p
                  initial={prefersReduced ? { opacity: 0 } : { opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.3, delay: 0.18, ease: 'easeOut' }}
                  className="text-xs text-muted"
                >
                  Ask Scout about Cyber Vault, security concepts, or study help in English, Urdu, or Roman Urdu.
                </motion.p>
                <div className="flex flex-wrap justify-center gap-2 pt-2">
                  {STARTER_CHIPS.map((chip, i) => (
                    <motion.button
                      key={chip}
                      type="button"
                      onClick={() => sendMessage(chip)}
                      initial={prefersReduced ? { opacity: 0 } : { opacity: 0, y: 12, scale: 0.92 }}
                      animate={{ opacity: 1, y: 0, scale: 1 }}
                      transition={
                        prefersReduced
                          ? { duration: 0.12 }
                          : { type: 'spring', stiffness: 360, damping: 22, delay: 0.24 + i * 0.07 }
                      }
                      whileHover={prefersReduced ? undefined : { y: -2, scale: 1.04 }}
                      whileTap={prefersReduced ? undefined : { scale: 0.95 }}
                      className="rounded-full border border-white/12 bg-panel px-3 py-1.5 text-xs text-ink transition-colors hover:border-accent/50 hover:text-ink"
                    >
                      {chip}
                    </motion.button>
                  ))}
                </div>
              </div>
            )}

            {messages.map((m) => (
              <motion.div
                key={m.id}
                layout={!prefersReduced}
                initial={
                  prefersReduced
                    ? { opacity: 0 }
                    : { opacity: 0, y: 14, x: m.role === 'user' ? 26 : -26, scale: 0.96 }
                }
                animate={{ opacity: 1, y: 0, x: 0, scale: 1 }}
                transition={
                  prefersReduced
                    ? { duration: 0.12 }
                    : { type: 'spring', stiffness: 380, damping: 28 }
                }
                className={`flex ${
                  m.role === 'user' ? 'justify-end' : 'justify-start'
                }`}
              >
                <div
                  className={`max-w-[85%] rounded-2xl px-3.5 py-2.5 ${
                    m.role === 'user'
                      ? 'bg-gradient-to-r from-accent to-accent-grad text-void'
                      : m.error
                        ? 'border border-accent/35 bg-accent/10 text-ink'
                        : 'border border-accent/10 bg-panel text-ink'
                  }`}
                >
                  {m.role === 'user' ? (
                    <p
                      dir="auto"
                      style={{
                        fontFamily: "'Manrope', 'Noto Naskh Arabic', sans-serif",
                        lineHeight: 1.7,
                      }}
                      className="whitespace-pre-wrap text-[13px]"
                    >
                      {m.text}
                    </p>
                  ) : (
                    <SafeMarkdown text={m.text} />
                  )}

                  {m.error && m.retryable && m.failedPrompt && (
                    <button
                      type="button"
                      onClick={() => sendMessage(m.failedPrompt!)}
                      className="mt-2 inline-flex items-center gap-1 rounded-full border border-accent/15 bg-void px-2.5 py-1 font-mono-tech text-[10px] text-ink hover:border-accent/50"
                    >
                      <RotateCcw className="h-3 w-3" />
                      Retry
                    </button>
                  )}
                </div>
              </motion.div>
            ))}

            {typingText !== null && (
              <div className="flex justify-start">
                <div className="max-w-[85%] rounded-2xl border border-accent/10 bg-panel px-3.5 py-2.5 text-ink">
                  <SafeMarkdown text={typingText} />
                </div>
              </div>
            )}

            {loading && (
              <motion.div
                initial={prefersReduced ? { opacity: 0 } : { opacity: 0, y: 10, scale: 0.98 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                transition={{ duration: prefersReduced ? 0.12 : 0.22, ease: 'easeOut' }}
                className="flex justify-start"
                role="status"
                aria-label="Scout is typing"
              >
                <div className="flex items-center gap-2 rounded-2xl border border-accent/10 bg-panel px-3.5 py-3">
                  <span className="block h-5 w-5 shrink-0 overflow-hidden rounded-full">
                    <ScoutLogo className="h-full w-full text-accent" />
                  </span>
                  <span className="flex items-center gap-1.5">
                  {[0, 1, 2].map((i) => (
                    <motion.span
                      key={i}
                      animate={
                        prefersReduced
                          ? undefined
                          : { y: [0, -5, 0], scale: [1, 1.35, 1], opacity: [0.45, 1, 0.45] }
                      }
                      transition={{
                        duration: 0.9,
                        repeat: Infinity,
                        ease: 'easeInOut',
                        delay: i * 0.15,
                      }}
                      className="h-1.5 w-1.5 rounded-full bg-accent"
                    />
                  ))}
                  </span>
                </div>
              </motion.div>
            )}
            <div ref={listEndRef} />
          </div>

          {/* Confirm / Cancel buttons when Scout asked for confirmation */}
          {confirmPhrase && (
            <div className="mx-3 mb-2 flex items-center gap-2">
              <button
                type="button"
                onClick={() => sendMessage(confirmPhrase)}
                className="flex-1 rounded-xl bg-accent px-3 py-2 text-xs font-semibold text-void hover:bg-accent"
              >
                Confirm
              </button>
              <button
                type="button"
                onClick={() => lastModelMsg && setDismissedConfirmId(lastModelMsg.id)}
                className="flex-1 rounded-xl border border-accent/15 bg-panel px-3 py-2 text-xs font-semibold text-ink hover:border-white/30"
              >
                Cancel
              </button>
            </div>
          )}

          {/* Delete-conversation confirmation, inside the chatbox */}
          {confirmClearOpen && (
            <div className="mx-3 mb-2 rounded-xl border border-accent/35 bg-accent/10 px-3 py-2.5">
              <p className="text-xs text-ink">Delete this conversation? This cannot be undone.</p>
              <div className="mt-2 flex items-center gap-2">
                <button
                  type="button"
                  onClick={confirmClearChat}
                  className="flex-1 rounded-lg bg-accent px-3 py-1.5 text-xs font-semibold text-void hover:bg-accent"
                >
                  Delete
                </button>
                <button
                  type="button"
                  autoFocus
                  onClick={() => setConfirmClearOpen(false)}
                  className="flex-1 rounded-lg border border-accent/15 bg-panel px-3 py-1.5 text-xs font-semibold text-ink hover:border-white/30"
                >
                  Cancel
                </button>
              </div>
            </div>
          )}

          {/* Voice notice */}
          {voiceNotice && (
            <div className="mx-3 mb-2 rounded-lg border border-accent/30 bg-accent/10 px-3 py-1.5 text-[11px] text-ink">
              {voiceNotice}
            </div>
          )}

          {/* Input Area */}
          <div className="border-t border-accent/10 p-3">
            <div className="flex items-end gap-2">
              <textarea
                ref={inputRef}
                dir="auto"
                rows={1}
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={handleKeyDown}
                placeholder="Ask Scout..."
                aria-label="Message Scout"
                style={{
                  fontFamily: "'Manrope', 'Noto Naskh Arabic', sans-serif",
                }}
                className="max-h-28 min-h-[38px] flex-1 resize-none rounded-xl border border-white/12 bg-void px-3 py-2 text-[13px] text-ink placeholder-faint-2 transition-shadow duration-200 focus:border-accent/60 focus:shadow-[0_0_0_3px_color-mix(in_srgb,var(--color-accent)_18%,transparent)] focus:outline-none"
              />

              {speechSupported ? (
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() =>
                      setVoiceLang((l) => (l === 'en-US' ? 'ur-PK' : 'en-US'))
                    }
                    aria-label="Toggle voice language"
                    className="rounded-lg border border-white/12 bg-panel px-2 py-2 font-mono-tech text-[10px] text-ink hover:border-accent/50"
                  >
                    {voiceLang === 'en-US' ? 'EN' : 'اردو'}
                  </button>
                  <button
                    type="button"
                    onClick={toggleVoice}
                    aria-label={listening ? 'Stop listening' : 'Start voice input'}
                    title={listening ? 'Listening...' : 'Voice input'}
                    className={`flex h-9 w-9 items-center justify-center rounded-xl border transition-colors ${
                      listening
                        ? 'animate-pulse border-accent bg-accent/20 text-accent'
                        : 'border-white/12 bg-panel text-muted hover:text-ink'
                    }`}
                  >
                    {listening ? (
                      <MicOff className="h-4 w-4" />
                    ) : (
                      <Mic className="h-4 w-4" />
                    )}
                  </button>
                </div>
              ) : (
                <span
                  title="Voice input isn't supported in this browser. Try Chrome or Edge."
                  className="rounded-lg border border-accent/10 px-2 py-2 text-[10px] text-faint-2"
                >
                  No Mic
                </span>
              )}

              <motion.button
                type="button"
                onClick={() => sendMessage(input)}
                disabled={!input.trim() || loading}
                aria-label="Send message"
                whileHover={prefersReduced ? undefined : { scale: 1.08, rotate: -4 }}
                whileTap={prefersReduced ? undefined : { scale: 0.9, rotate: 3 }}
                transition={{ type: 'spring', stiffness: 420, damping: 20 }}
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-accent text-void shadow-[0_0_16px_color-mix(in_srgb,var(--color-accent)_35%,transparent)] transition-colors hover:bg-accent disabled:cursor-not-allowed disabled:opacity-40"
              >
                <Send className="h-4 w-4" />
              </motion.button>

              {/* Close, down by the send button where the cursor already
                  is: the Scout logo, smaller, with a collapse chevron. */}
              <motion.button
                type="button"
                onClick={closePanel}
                aria-label="Close Scout"
                data-sfx="own"
                title="Close Scout"
                whileHover={prefersReduced ? undefined : { scale: 1.06 }}
                whileTap={prefersReduced ? undefined : { scale: 0.94 }}
                transition={{ duration: 0.16, ease: 'easeOut' }}
                className="relative h-9 w-9 shrink-0 rounded-xl border border-accent/50 bg-void shadow-[0_0_14px_color-mix(in_srgb,var(--color-accent)_30%,transparent)] focus:outline-none focus:ring-2 focus:ring-accent"
              >
                <span className="block h-full w-full overflow-hidden rounded-xl">
                  <ScoutLogo className="h-full w-full text-accent" />
                </span>
                <span className="absolute -bottom-1 -right-1 flex h-4 w-4 items-center justify-center rounded-full border border-void bg-gradient-to-r from-accent to-accent-grad text-void">
                  <ChevronDown className="h-3 w-3" aria-hidden="true" />
                </span>
              </motion.button>
            </div>

            {listening && (
              <p className="mt-1.5 font-mono-tech text-[10px] text-accent">
                Listening...
              </p>
            )}

            <p className="mt-2 text-center text-[10px] text-faint">
              Scout uses Google Gemini. Don&apos;t share passwords or private information.
            </p>
          </div>
        </motion.section>
      )}
      </AnimatePresence>

    </>
  );

  return createPortal(content, document.body);
}
