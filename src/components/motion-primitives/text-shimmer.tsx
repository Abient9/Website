'use client';
import React, { useMemo } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import { cn } from '@/lib/utils';

export type TextShimmerProps = {
  children: string;
  as?: 'p' | 'span' | 'div';
  className?: string;
  duration?: number;
  spread?: number;
};

function TextShimmerComponent({
  children,
  as = 'span',
  className,
  duration = 2.6,
  spread = 2,
}: TextShimmerProps) {
  const prefersReduced = useReducedMotion();
  const MotionComponent = motion[as];

  const dynamicSpread = useMemo(() => children.length * spread, [children, spread]);

  if (prefersReduced) {
    const Tag = as;
    return <Tag className={cn('text-[#F3F4F6]', className)}>{children}</Tag>;
  }

  return (
    <MotionComponent
      className={cn(
        'relative inline-block bg-[length:250%_100%,auto] bg-clip-text text-transparent',
        '[--base-color:#9CA3B0] [--base-gradient-color:#FFFFFF]',
        '[background-repeat:no-repeat,padding-box] [--bg:linear-gradient(90deg,#0000_calc(50%-var(--spread)),var(--base-gradient-color),#0000_calc(50%+var(--spread)))]',
        className
      )}
      initial={{ backgroundPosition: '100% center' }}
      animate={{ backgroundPosition: '0% center' }}
      transition={{
        repeat: Infinity,
        duration,
        ease: 'linear',
      }}
      style={
        {
          '--spread': `${dynamicSpread}px`,
          backgroundImage: `var(--bg), linear-gradient(var(--base-color), var(--base-color))`,
        } as React.CSSProperties
      }
    >
      {children}
    </MotionComponent>
  );
}

export const TextShimmer = React.memo(TextShimmerComponent);
