import { useEffect, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { KeyRound, StickyNote } from 'lucide-react';
import { cn } from '@/lib/utils';
import { TextScramble } from '@/components/motion-primitives/text-scramble';
import { CopyButton } from '@/components/CopyButton';

type LabMode = 'base64' | 'hex' | 'sha256' | 'jwt';
const SCRATCHPAD_KEY = 'cybervault-scratchpad-v1';

function toHex(str: string): string {
  return Array.from(new TextEncoder().encode(str))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join(' ');
}

function safeDecodeJwt(token: string): { text: string; isError: boolean; isPlaceholder: boolean } {
  const parts = token.trim().split('.');
  if (parts.length < 2) {
    return {
      text: 'Paste a JWT (header.payload.signature) to decode.',
      isError: false,
      isPlaceholder: true,
    };
  }
  try {
    const decodePart = (p: string) => {
      const b64 = p.replace(/-/g, '+').replace(/_/g, '/');
      const padded = b64 + '='.repeat((4 - (b64.length % 4)) % 4);
      return JSON.parse(atob(padded));
    };
    return {
      text: JSON.stringify(
        {
          header: decodePart(parts[0]),
          payload: decodePart(parts[1]),
          signaturePresent: Boolean(parts[2]),
        },
        null,
        2
      ),
      isError: false,
      isPlaceholder: false,
    };
  } catch {
    return {
      text: 'Unable to decode JWT segments cleanly.',
      isError: true,
      isPlaceholder: false,
    };
  }
}

export function ToolsSection() {
  const [mode, setMode] = useState<LabMode>('base64');
  const [input, setInput] = useState('');
  const [shaOutput, setShaOutput] = useState('');

  const [scratchpad, setScratchpad] = useState(() => {
    try {
      return localStorage.getItem(SCRATCHPAD_KEY) ?? '';
    } catch {
      return '';
    }
  });

  useEffect(() => {
    try {
      localStorage.setItem(SCRATCHPAD_KEY, scratchpad);
    } catch {
      // ignore storage errors
    }
  }, [scratchpad]);

  const [shaError, setShaError] = useState(false);

  useEffect(() => {
    if (mode !== 'sha256') return;
    if (!input) {
      setShaOutput('');
      setShaError(false);
      return;
    }
    let active = true;
    const data = new TextEncoder().encode(input);
    crypto.subtle
      .digest('SHA-256', data)
      .then((buf) => {
        if (!active) return;
        const hex = Array.from(new Uint8Array(buf))
          .map((b) => b.toString(16).padStart(2, '0'))
          .join('');
        setShaOutput(hex);
        setShaError(false);
      })
      .catch(() => {
        if (active) {
          setShaOutput('Web Crypto SHA-256 unavailable.');
          setShaError(true);
        }
      });
    return () => {
      active = false;
    };
  }, [input, mode]);

  const outputState = (() => {
    if (!input) {
      return { text: 'Output will appear here...', isError: false, isPlaceholder: true };
    }
    if (mode === 'base64') {
      try {
        return {
          text: btoa(unescape(encodeURIComponent(input))),
          isError: false,
          isPlaceholder: false,
        };
      } catch {
        return { text: 'Encoding error', isError: true, isPlaceholder: false };
      }
    }
    if (mode === 'hex') {
      return { text: toHex(input), isError: false, isPlaceholder: false };
    }
    if (mode === 'sha256') {
      return {
        text: shaOutput || 'Output will appear here...',
        isError: shaError,
        isPlaceholder: !shaOutput,
      };
    }
    return safeDecodeJwt(input);
  })();

  const containerVariants = {
    hidden: {},
    visible: {
      transition: { staggerChildren: 0.04, delayChildren: 0.05 },
    },
  };

  const itemVariants = {
    hidden: { opacity: 0, y: 18 },
    visible: {
      opacity: 1,
      y: 0,
      transition: { duration: 0.36, ease: [0.23, 1, 0.32, 1] as const },
    },
  };

  return (
    <motion.div
      variants={containerVariants}
      initial="hidden"
      animate="visible"
      className="mx-auto max-w-6xl px-6 pb-24 pt-28 sm:px-10"
    >
      <motion.div variants={itemVariants} className="mb-10">
        <h2 className="font-display text-[clamp(2rem,3.6vw,2.9rem)] font-semibold tracking-[-0.03em] text-[#C7F8FE]">
          Tools
        </h2>
      </motion.div>

      <div className="grid gap-8 lg:grid-cols-12">
        <motion.div
          variants={itemVariants}
          className="rounded-3xl border border-[#50E8F4]/10 bg-[#001619]/90 p-7 lg:col-span-7"
        >
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.08] pb-5">
            <div className="flex items-center gap-2 font-mono-tech text-xs text-[#C7F8FE]">
              <KeyRound className="h-4 w-4 text-[#50E8F4]" />
              ENCODER / HASH
            </div>
            <div className="inline-flex rounded-full border border-[#50E8F4]/10 bg-[#001619] p-1">
              {(
                [
                  { id: 'base64', label: 'BASE64' },
                  { id: 'hex', label: 'HEX' },
                  { id: 'sha256', label: 'SHA-256' },
                  { id: 'jwt', label: 'JWT' },
                ] as const
              ).map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setMode(item.id)}
                  className={cn(
                    'relative rounded-full px-3 py-1 font-mono-tech text-[10px] tracking-[0.06em] transition-colors',
                    mode === item.id ? 'text-[#001619]' : 'text-[#8FB8C4] hover:text-[#C7F8FE]'
                  )}
                >
                  {mode === item.id && (
                    <motion.span
                      layoutId="tool-mode-pill"
                      transition={{ type: 'spring', stiffness: 460, damping: 32, mass: 0.65 }}
                      className="absolute inset-0 rounded-full bg-[#50E8F4]"
                    />
                  )}
                  <span className="relative z-10">{item.label}</span>
                </button>
              ))}
            </div>
          </div>

          <div className="mt-5 space-y-4">
            <div>
              <label htmlFor="tool-input" className="mb-1.5 block font-mono-tech text-[11px] text-[#8FB8C4]">
                INPUT
              </label>
              <textarea
                id="tool-input"
                rows={4}
                value={input}
                onChange={(e) => setInput(e.target.value)}
                placeholder="Paste text, payload, or JWT..."
                className="w-full rounded-2xl border border-[#50E8F4]/10 bg-[#001619] p-3.5 font-mono-tech text-xs text-[#C7F8FE] placeholder:text-[#8FB8C4]/50 focus:border-[#50E8F4]/60 focus:outline-none"
              />
            </div>

            <div>
              <div className="mb-1.5 flex items-center justify-between">
                <span className="font-mono-tech text-[11px] text-[#8FB8C4]">
                  OUTPUT ({mode.toUpperCase()})
                </span>
                <CopyButton
                  text={outputState.text}
                  label="Copy encoder output"
                  className="rounded-full px-3 py-1"
                />
              </div>
              <pre
                className={cn(
                  'min-h-[112px] overflow-x-auto whitespace-pre-wrap break-all rounded-2xl border border-[#50E8F4]/10 bg-[#001619] p-3.5 font-mono-tech text-xs',
                  outputState.isError
                    ? 'text-[#50E8F4]'
                    : outputState.isPlaceholder
                      ? 'text-[#8FB8C4]'
                      : 'text-[#C7F8FE]'
                )}
              >
                {outputState.isPlaceholder || outputState.isError ? (
                  outputState.text
                ) : (
                  // Quick decrypt scramble (<400ms) whenever the mode changes.
                  <TextScramble key={mode} duration={0.35} speed={0.03} as="span">
                    {outputState.text}
                  </TextScramble>
                )}
              </pre>
            </div>
          </div>
        </motion.div>

        <motion.div
          variants={itemVariants}
          className="rounded-3xl border border-[#50E8F4]/10 bg-[#001619]/90 p-7 lg:col-span-5"
        >
          <div className="flex items-center justify-between border-b border-white/[0.08] pb-5">
            <div className="flex items-center gap-2 font-mono-tech text-xs text-[#C7F8FE]">
              <StickyNote className="h-4 w-4 text-[#50E8F4]" />
              SCRATCHPAD
            </div>
            <span className="font-mono-tech text-[10px] text-[#8FB8C4]">AUTO-SAVED</span>
          </div>
          <textarea
            rows={12}
            value={scratchpad}
            onChange={(e) => setScratchpad(e.target.value)}
            placeholder="Write quick notes..."
            aria-label="Scratchpad"
            className="mt-5 w-full rounded-2xl border border-[#50E8F4]/10 bg-[#001619] p-4 font-mono-tech text-xs leading-relaxed text-[#C7F8FE] placeholder:text-[#8FB8C4]/50 focus:border-[#50E8F4]/60 focus:outline-none"
          />
        </motion.div>
      </div>
    </motion.div>
  );
}
