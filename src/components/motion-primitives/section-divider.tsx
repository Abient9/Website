import { motion, useReducedMotion } from 'motion/react';
import { GlowEffect } from './glow-effect';

interface SectionDividerProps {
  label?: string;
  code?: string;
}

/**
 * Motion Primitives non-flat section divider:
 * Combines a sweeping crimson GlowEffect backdrop with an animated
 * laser-line reveal and technical telemetry node.
 */
export function SectionDivider({ label, code }: SectionDividerProps) {
  const prefersReduced = useReducedMotion();

  return (
    <div className="relative mx-auto my-6 max-w-7xl px-6 sm:px-10">
      <div className="relative flex h-16 items-center justify-center overflow-hidden">
        {/* Ambient non-flat crimson glow band */}
        <div className="pointer-events-none absolute inset-x-12 top-1/2 h-10 -translate-y-1/2 opacity-35">
          <GlowEffect
            colors={['#E11D2E', '#7F1D1D', '#FF4D58', '#050507']}
            mode="flowHorizontal"
            blur="strong"
            duration={7}
          />
        </div>

        {/* Sweeping laser border line */}
        <motion.div
          initial={prefersReduced ? { opacity: 1 } : { scaleX: 0, opacity: 0.2 }}
          whileInView={{ scaleX: 1, opacity: 1 }}
          viewport={{ once: true, amount: 0.6 }}
          transition={{ duration: 0.75, ease: [0.23, 1, 0.32, 1] }}
          className="h-px w-full origin-center bg-gradient-to-r from-transparent via-[#E11D2E]/70 to-transparent"
        />

        {(label || code) && (
          <motion.div
            initial={prefersReduced ? { opacity: 1 } : { opacity: 0, scale: 0.94 }}
            whileInView={{ opacity: 1, scale: 1 }}
            viewport={{ once: true, amount: 0.6 }}
            transition={{ duration: 0.45, delay: 0.12, ease: [0.23, 1, 0.32, 1] }}
            className="absolute flex items-center gap-2.5 rounded-full border border-white/10 bg-[#0D0E12]/95 px-4 py-1.5 backdrop-blur-md"
          >
            <span className="h-1.5 w-1.5 rounded-full bg-[#FF4D58] shadow-[0_0_8px_#FF4D58]" />
            {code && (
              <span className="font-mono-tech text-[11px] tracking-[0.14em] text-[#FF4D58]">
                {code}
              </span>
            )}
            {label && (
              <span className="font-mono-tech text-[11px] uppercase tracking-[0.12em] text-[#9CA3B0]">
                {label}
              </span>
            )}
          </motion.div>
        )}
      </div>
    </div>
  );
}
