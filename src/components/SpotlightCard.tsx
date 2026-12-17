import React, { useRef } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import { cn } from '@/lib/utils';

interface SpotlightCardProps {
  children: React.ReactNode;
  className?: string;
  onClick?: () => void;
  index?: number;
  role?: string;
  tabIndex?: number;
  ariaLabel?: string;
  onKeyDown?: (e: React.KeyboardEvent<HTMLDivElement>) => void;
}

export function SpotlightCard({
  children,
  className,
  onClick,
  index = 0,
  role,
  tabIndex,
  ariaLabel,
  onKeyDown,
}: SpotlightCardProps) {
  const prefersReduced = useReducedMotion();
  const cardRef = useRef<HTMLDivElement>(null);
  const spotRef = useRef<HTMLDivElement>(null);

  const handleMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    if (prefersReduced || !cardRef.current) return;
    if (window.matchMedia('(pointer: coarse)').matches) return;
    const rect = cardRef.current.getBoundingClientRect();
    // Write straight to the DOM: setState here re-rendered the card on
    // every mousemove, which read as jitter across books/notes.
    if (spotRef.current) {
      spotRef.current.style.background = `radial-gradient(240px circle at ${e.clientX - rect.left}px ${e.clientY - rect.top}px, color-mix(in srgb, var(--color-accent) 12%, transparent), transparent 70%)`;
      spotRef.current.style.opacity = '1';
    }
  };

  return (
    <motion.div
      ref={cardRef}
      layout={!prefersReduced}
      initial={prefersReduced ? { opacity: 0 } : { opacity: 0, y: 14, scale: 0.98 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      exit={prefersReduced ? { opacity: 0 } : { opacity: 0, scale: 0.92, y: 8 }}
      transition={{
        duration: 0.24,
        delay: Math.min(index, 8) * 0.04,
        ease: [0.23, 1, 0.32, 1],
      }}
      whileHover={prefersReduced ? undefined : { y: -3 }}
      onMouseMove={handleMouseMove}
      onMouseLeave={() => { if (spotRef.current) spotRef.current.style.opacity = '0'; }}
      onClick={onClick}
      role={role}
      tabIndex={tabIndex}
      aria-label={ariaLabel}
      onKeyDown={onKeyDown}
      className={cn(
        'relative overflow-hidden transition-[border-color,box-shadow] duration-200 hover:border-accent/45 hover:shadow-[0_8px_28px_color-mix(in_srgb,var(--color-accent)_12%,transparent)]',
        className
      )}
    >
      <div
        ref={spotRef}
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 opacity-0 transition-opacity duration-200"
      />
      {children}
    </motion.div>
  );
}
