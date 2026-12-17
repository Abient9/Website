'use client';
import { cn } from '@/lib/utils';
import { motion, useReducedMotion, type Transition } from 'motion/react';
import type React from 'react';

export type GlowEffectProps = {
  className?: string;
  style?: React.CSSProperties;
  colors?: string[];
  mode?:
    | 'rotate'
    | 'pulse'
    | 'breathe'
    | 'colorShift'
    | 'flowHorizontal'
    | 'static';
  blur?:
    | number
    | 'softest'
    | 'soft'
    | 'medium'
    | 'strong'
    | 'stronger'
    | 'strongest'
    | 'none';
  transition?: Transition;
  scale?: number;
  duration?: number;
};

export function GlowEffect({
  className,
  style,
  colors = ['var(--color-accent)', 'var(--color-accent)', 'var(--color-accent-dark)', 'var(--color-accent)'],
  mode = 'breathe',
  blur = 'strong',
  transition,
  scale = 1,
  duration = 6,
}: GlowEffectProps) {
  const prefersReduced = useReducedMotion();
  const effectiveMode = prefersReduced ? 'static' : mode;

  const BASE_TRANSITION: Transition = {
    repeat: Infinity,
    duration,
    ease: 'linear',
  };

  const animations = {
    rotate: {
      background: [
        `conic-gradient(from 0deg at 50% 50%, ${colors.join(', ')})`,
        `conic-gradient(from 360deg at 50% 50%, ${colors.join(', ')})`,
      ],
      transition: { ...(transition ?? BASE_TRANSITION) },
    },
    pulse: {
      background: colors.map(
        (color) =>
          `radial-gradient(circle at 50% 50%, ${color} 0%, transparent 100%)`
      ),
      scale: [1 * scale, 1.08 * scale, 1 * scale],
      opacity: [0.45, 0.78, 0.45],
      transition: {
        ...(transition ?? {
          ...BASE_TRANSITION,
          repeatType: 'mirror' as const,
        }),
      },
    },
    breathe: {
      background: colors.map(
        (color) =>
          `radial-gradient(circle at 50% 50%, ${color} 0%, transparent 100%)`
      ),
      scale: [1 * scale, 1.04 * scale, 1 * scale],
      transition: {
        ...(transition ?? {
          ...BASE_TRANSITION,
          repeatType: 'mirror' as const,
        }),
      },
    },
    colorShift: {
      background: colors.map((color, index) => {
        const nextColor = colors[(index + 1) % colors.length];
        return `conic-gradient(from 0deg at 50% 50%, ${color} 0%, ${nextColor} 50%, ${color} 100%)`;
      }),
      transition: {
        ...(transition ?? {
          ...BASE_TRANSITION,
          repeatType: 'mirror' as const,
        }),
      },
    },
    flowHorizontal: {
      background: colors.map((color) => {
        const nextColor = colors[(colors.indexOf(color) + 1) % colors.length];
        return `linear-gradient(to right, ${color}, ${nextColor})`;
      }),
      transition: {
        ...(transition ?? {
          ...BASE_TRANSITION,
          repeatType: 'mirror' as const,
        }),
      },
    },
    static: {
      background: `radial-gradient(circle at 50% 50%, ${colors[0]} 0%, transparent 72%)`,
    },
  };

  const presets: Record<string, string> = {
    softest: 'blur-xs',
    soft: 'blur-sm',
    medium: 'blur-md',
    strong: 'blur-lg',
    stronger: 'blur-xl',
    strongest: 'blur-2xl',
    none: 'blur-none',
  };

  const blurClass = typeof blur === 'number' ? '' : presets[blur] ?? 'blur-lg';

  return (
    <motion.div
      aria-hidden="true"
      style={
        {
          ...style,
          '--scale': scale,
          ...(typeof blur === 'number' ? { filter: `blur(${Math.min(blur, 20)}px)` } : {}),
          willChange: 'transform',
          backfaceVisibility: 'hidden',
        } as React.CSSProperties
      }
      animate={animations[effectiveMode]}
      className={cn(
        'pointer-events-none absolute inset-0 h-full w-full scale-[var(--scale)] transform-gpu',
        blurClass,
        className
      )}
    />
  );
}
