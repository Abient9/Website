import { useRef, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { Check, Copy } from 'lucide-react';
import { cn } from '@/lib/utils';

/**
 * Copy button: glyph swaps to a check with a small pop, holds 1.5s,
 * returns (taste/motion.md copy-button rule; impeccable: feedback
 * 100-150ms, press scale 0.97). Reused in Commands, Tools and the drawer.
 */
export function CopyButton({
  text,
  label,
  className,
  copiedLabel = 'COPIED',
  labelText = 'COPY',
}: {
  text: string;
  label: string;
  className?: string;
  copiedLabel?: string;
  labelText?: string;
}) {
  const prefersReduced = useReducedMotion();
  const [copied, setCopied] = useState(false);
  const timerRef = useRef<number | null>(null);

  const handleCopy = () => {
    navigator.clipboard?.writeText(text);
    setCopied(true);
    if (timerRef.current) window.clearTimeout(timerRef.current);
    timerRef.current = window.setTimeout(() => setCopied(false), 1500);
  };

  return (
    <motion.button
      type="button"
      onClick={handleCopy}
      aria-label={label}
      whileTap={prefersReduced ? undefined : { scale: 0.97 }}
      className={cn(
        'btn-tactile flex shrink-0 items-center gap-1.5 rounded-lg border border-white/12 bg-[#0D0E12] px-2.5 py-1.5 font-mono-tech text-[10px] text-[#F3F4F6] hover:border-[#E11D2E]/50',
        className
      )}
    >
      <AnimatePresence mode="wait" initial={false}>
        <motion.span
          key={copied ? 'check' : 'copy'}
          initial={prefersReduced ? { opacity: 0 } : { opacity: 0, scale: 0.6 }}
          animate={{ opacity: 1, scale: 1 }}
          exit={prefersReduced ? { opacity: 0 } : { opacity: 0, scale: 0.6 }}
          transition={{ duration: 0.12, ease: [0.16, 1, 0.3, 1] }}
          className="flex items-center gap-1.5"
        >
          {copied ? (
            <>
              <Check className="h-3 w-3 text-emerald-400" />
              <span>{copiedLabel}</span>
            </>
          ) : (
            <>
              <Copy className="h-3 w-3 text-[#9CA3B0]" />
              <span>{labelText}</span>
            </>
          )}
        </motion.span>
      </AnimatePresence>
    </motion.button>
  );
}
