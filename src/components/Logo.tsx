import { motion, useReducedMotion } from 'motion/react';
import { cn } from '@/lib/utils';

/**
 * The one Cyber Vault mark, used everywhere: intro overlay, navbar and
 * login screen (previously three different marks: cube in the navbar,
 * shield on login, none in the intro). The geometry is the navbar's
 * original hexagon-cube outline, kept byte-for-byte so the favicon in
 * index.html still matches it.
 */
export function LogoMark({
  className,
  animated = false,
  delay = 0,
}: {
  className?: string;
  /** Draw the stroke in (intro only). Static everywhere else. */
  animated?: boolean;
  delay?: number;
}) {
  const prefersReduced = useReducedMotion();
  if (animated && !prefersReduced) {
    return (
      <svg
        viewBox="0 0 24 24"
        className={className}
        fill="none"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <motion.polygon
          points="12 2 20 7 20 17 12 22 4 17 4 7"
          initial={{ pathLength: 0, opacity: 0.4 }}
          animate={{ pathLength: 1, opacity: 1 }}
          transition={{ duration: 0.7, delay, ease: 'easeOut' }}
        />
        <motion.polyline
          points="4 7 12 12 20 7"
          initial={{ pathLength: 0 }}
          animate={{ pathLength: 1 }}
          transition={{ duration: 0.4, delay: delay + 0.35, ease: 'easeOut' }}
        />
        <motion.line
          x1="12"
          y1="22"
          x2="12"
          y2="12"
          initial={{ pathLength: 0 }}
          animate={{ pathLength: 1 }}
          transition={{ duration: 0.3, delay: delay + 0.5, ease: 'easeOut' }}
        />
      </svg>
    );
  }
  return (
    <svg
      viewBox="0 0 24 24"
      className={className}
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <polygon points="12 2 20 7 20 17 12 22 4 17 4 7" />
      <polyline points="4 7 12 12 20 7" />
      <line x1="12" y1="22" x2="12" y2="12" />
    </svg>
  );
}

export function Logo({
  className,
  markClassName,
  animated = false,
}: {
  className?: string;
  markClassName?: string;
  animated?: boolean;
}) {
  return (
    <span className={cn('inline-flex items-center gap-3', className)}>
      <span className="flex h-8 w-8 items-center justify-center rounded-lg border border-[#E11D2E]/50 bg-[#0D0E12]">
        <LogoMark animated={animated} className={cn('h-4 w-4 text-[#FF4D58]', markClassName)} />
      </span>
      <span className="font-display text-[17px] font-medium tracking-[-0.02em] text-[#F3F4F6]">
        Cyber <span className="text-[#9CA3B0]">Vault</span>
      </span>
    </span>
  );
}
