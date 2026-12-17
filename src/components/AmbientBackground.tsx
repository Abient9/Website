import { useEffect, useState } from 'react';
import { motion, useReducedMotion } from 'motion/react';

export function AmbientBackground() {
  const prefersReduced = useReducedMotion();
  const [hidden, setHidden] = useState(false);

  useEffect(() => {
    const onVis = () => setHidden(document.hidden);
    document.addEventListener('visibilitychange', onVis);
    return () => document.removeEventListener('visibilitychange', onVis);
  }, []);

  if (prefersReduced || hidden) {
    return null;
  }

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-0 overflow-hidden"
    >
      {/* Faint grid, drifting slowly by transform only. Pauses with the
          tab via `hidden` below. */}
      <motion.div
        animate={hidden ? undefined : { x: [0, -24, 0], y: [0, -16, 0] }}
        transition={{ duration: 48, repeat: Infinity, ease: 'linear' }}
        className="absolute -inset-[10%] opacity-[0.035] will-change-transform"
        style={{
          backgroundImage:
            'linear-gradient(to right, color-mix(in srgb, var(--color-accent) 35%, transparent) 1px, transparent 1px), linear-gradient(to bottom, color-mix(in srgb, var(--color-accent) 35%, transparent) 1px, transparent 1px)',
          backgroundSize: '48px 48px',
        }}
      />

      {/* Static blurred red glows moved via transform only */}
      {/* Glows are STATIC: animating huge blurred layers forces a full
          repaint every frame and made the whole page jitter. The radial
          gradient gives the same soft glow with zero blur cost. */}
      <div
        className="absolute -top-40 left-1/4 h-[520px] w-[520px] rounded-full"
        style={{ background: 'radial-gradient(circle, color-mix(in srgb, var(--color-accent) 10%, transparent) 0%, transparent 65%)' }}
      />
      <div
        className="absolute bottom-0 right-1/5 h-[460px] w-[460px] rounded-full"
        style={{ background: 'radial-gradient(circle, color-mix(in srgb, var(--color-ink) 7%, transparent) 0%, transparent 65%)' }}
      />
    </div>
  );
}
