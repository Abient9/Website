'use client';
import { motion, useScroll, useSpring, type SpringOptions } from 'motion/react';
import { cn } from '@/lib/utils';
import type { RefObject } from 'react';

export type ScrollProgressProps = {
  className?: string;
  springOptions?: SpringOptions;
  containerRef?: RefObject<HTMLDivElement | null>;
};

const DEFAULT_SPRING_OPTIONS: SpringOptions = {
  stiffness: 220,
  damping: 40,
  restDelta: 0.001,
};

export function ScrollProgress({
  className,
  springOptions,
  containerRef,
}: ScrollProgressProps) {
  const { scrollYProgress } = useScroll({
    container: containerRef as RefObject<HTMLElement> | undefined,
  });

  const scaleX = useSpring(scrollYProgress, {
    ...DEFAULT_SPRING_OPTIONS,
    ...(springOptions ?? {}),
  });

  return (
    <motion.div
      aria-hidden="true"
      className={cn('inset-x-0 top-0 h-[2px] origin-left', className)}
      style={{ scaleX }}
    />
  );
}
