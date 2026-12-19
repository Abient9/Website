import { useEffect, useState } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import { TextScramble } from '@/components/motion-primitives/text-scramble';
import { LogoMark } from '@/components/Logo';

/**
 * Opening logo (~2.4s, once per browser session).
 * (a) 0.0-0.7s mark draws in with a red glow, then a soft pulse;
 * (b) 0.5-1.4s "CYBER VAULT" decodes/scrambles, one red scan line sweeps;
 * (c) 1.4-1.7s hold + small glow flash;
 * (d) 1.7-2.4s the overlay splits along a glowing centre line (vault door),
 *     logo scales up slightly and fades, site revealed underneath.
 * The app mounts and loads behind the overlay; the overlay is
 * pointer-events-none (only the Skip button takes pointer events) and is
 * removed from the DOM when finished. Escape / Space / Skip ends it at
 * once. Reduced motion: a plain 0.6s logo fade, no split. No sound.
 */
export function IntroOverlay({ onDone }: { onDone: () => void }) {
  const prefersReduced = useReducedMotion();
  const [phase, setPhase] = useState<'in' | 'split'>('in');
  const [scrambleOn, setScrambleOn] = useState(false);
  const [flash, setFlash] = useState(false);

  useEffect(() => {
    if (prefersReduced) {
      const t = window.setTimeout(onDone, 600);
      return () => window.clearTimeout(t);
    }
    const timers = [
      window.setTimeout(() => setScrambleOn(true), 500),
      window.setTimeout(() => setFlash(true), 1400),
      window.setTimeout(() => setPhase('split'), 1700),
      window.setTimeout(onDone, 2400),
    ];
    return () => timers.forEach((t) => window.clearTimeout(t));
  }, [prefersReduced, onDone]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' || e.key === ' ') {
        e.preventDefault();
        onDone();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onDone]);

  if (prefersReduced) {
    return (
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 z-[100] flex items-center justify-center bg-void"
      >
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.3 }}
          className="flex flex-col items-center gap-4"
        >
          <LogoMark className="h-12 w-12 text-accent" />
          <span className="font-display text-2xl font-semibold tracking-[0.08em] text-ink">
            CYBER VAULT
          </span>
        </motion.div>
      </div>
    );
  }

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-[100] overflow-hidden"
    >
      {/* Vault-door halves */}
      <motion.div
        animate={phase === 'split' ? { y: '-100%' } : { y: '0%' }}
        transition={{ duration: 0.7, ease: [0.16, 1, 0.3, 1] }}
        className="absolute inset-x-0 top-0 h-1/2 bg-void"
      />
      <motion.div
        animate={phase === 'split' ? { y: '100%' } : { y: '0%' }}
        transition={{ duration: 0.7, ease: [0.16, 1, 0.3, 1] }}
        className="absolute inset-x-0 bottom-0 h-1/2 bg-void"
      />
      {/* Glowing centre seam */}
      <motion.div
        animate={phase === 'split' ? { opacity: 0 } : { opacity: 1 }}
        transition={{ duration: 0.2 }}
        className="absolute inset-x-0 top-1/2 h-px bg-accent shadow-[0_0_24px_4px_color-mix(in_srgb,var(--color-accent)_55%,transparent)]"
      />
      {/* Hold flash */}
      <motion.div
        animate={flash ? { opacity: [0, 0.22, 0] } : { opacity: 0 }}
        transition={{ duration: 0.3 }}
        className="absolute inset-0 bg-[radial-gradient(circle_at_center,color-mix(in_srgb,var(--color-accent)_50%,transparent),transparent_65%)]"
      />

      {/* Radial burst — curved lines radiating from the central node,
          zooming past the camera like the BL00D.MONEY hub zoom */}
      <motion.svg
        aria-hidden="true"
        viewBox="0 0 1000 1000"
        initial={{ scale: 0.35, opacity: 0, rotate: -6 }}
        animate={
          phase === 'split'
            ? { scale: 2.6, opacity: 0, rotate: 4 }
            : { scale: 1.15, opacity: 0.85, rotate: 0 }
        }
        transition={{ duration: phase === 'split' ? 0.7 : 1.7, ease: [0.16, 1, 0.3, 1] }}
        className="absolute left-1/2 top-1/2 h-[130vmin] w-[130vmin] -translate-x-1/2 -translate-y-1/2"
      >
        {Array.from({ length: 36 }, (_, i) => {
          const angle = (i / 36) * Math.PI * 2;
          const bend = (i % 2 === 0 ? 1 : -1) * 90;
          const x2 = 500 + Math.cos(angle) * 520;
          const y2 = 500 + Math.sin(angle) * 520;
          const cx = 500 + Math.cos(angle) * 260 - Math.sin(angle) * bend;
          const cy = 500 + Math.sin(angle) * 260 + Math.cos(angle) * bend;
          return (
            <path
              key={i}
              d={`M 500 500 Q ${cx} ${cy} ${x2} ${y2}`}
              fill="none"
              stroke="var(--color-accent)"
              strokeWidth={i % 5 === 0 ? 1.6 : 0.8}
              opacity={i % 5 === 0 ? 0.55 : 0.28}
            />
          );
        })}
        <circle cx="500" cy="500" r="46" fill="none" stroke="var(--color-accent)" strokeWidth="1.5" opacity="0.7" />
        <circle cx="500" cy="500" r="86" fill="none" stroke="var(--color-accent-soft)" strokeWidth="1" opacity="0.4" />
      </motion.svg>

      {/* Logo + wordmark */}
      <motion.div
        animate={
          phase === 'split'
            ? { opacity: 0, scale: 1.06, y: -8 }
            : { opacity: 1, scale: 1, y: 0 }
        }
        transition={{ duration: 0.7, ease: [0.16, 1, 0.3, 1] }}
        className="absolute inset-0 flex flex-col items-center justify-center gap-5"
      >
        <motion.div
          initial={{ scale: 2.4, opacity: 0 }}
          animate={{ scale: 1, opacity: [0, 1, 0.78, 1] }}
          transition={{
            scale: { duration: 1.15, ease: [0.16, 1, 0.3, 1] },
            opacity: { duration: 1.4, times: [0, 0.35, 0.72, 1] },
          }}
          className="drop-shadow-[0_0_18px_color-mix(in_srgb,var(--color-accent)_55%,transparent)]"
        >
          <LogoMark animated className="h-16 w-16 text-accent" />
        </motion.div>
        <div className="relative overflow-hidden">
          <div className="font-display text-3xl font-semibold tracking-[0.14em] text-ink">
            {scrambleOn ? (
              <TextScramble duration={0.9} speed={0.03} as="span">
                CYBER VAULT
              </TextScramble>
            ) : (
              <span className="opacity-0">CYBER VAULT</span>
            )}
          </div>
          {/* One scan-line sweep across the wordmark */}
          {scrambleOn && phase === 'in' && (
            <motion.div
              initial={{ x: '-120%' }}
              animate={{ x: '120%' }}
              transition={{ duration: 0.9, ease: 'easeInOut' }}
              className="absolute inset-y-0 w-1/3 bg-gradient-to-r from-transparent via-accent/60 to-transparent"
            />
          )}
        </div>
        <p className="font-mono-tech text-[11px] tracking-[0.3em] text-muted">
          OPERATOR AUTHENTICATION
        </p>
      </motion.div>

      <button
        type="button"
        onClick={onDone}
        className="pointer-events-auto absolute bottom-6 right-6 rounded-full border border-accent/15 bg-void/80 px-4 py-1.5 font-mono-tech text-[11px] text-muted hover:text-ink"
      >
        Skip
      </button>
    </div>
  );
}
