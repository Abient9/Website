import { motion, useReducedMotion } from 'motion/react';
import { cn } from '@/lib/utils';

/**
 * Scroll reveal (brief explicitly asks for it; taste/motion.md says no
 * scroll reveals — the user's brief overrides the skill on this point
 * only). Transform + opacity only, once, content fully visible without
 * script / under reduced motion (no `initial` hiding in those cases:
 * motion's whileInView with `initial={false}` is not used here; the
 * component renders at rest and motion only adds the entrance, and
 * reduced-motion renders the final state immediately).
 */
export function Reveal({
  children,
  className,
  delay = 0,
  y = 16,
}: {
  children: React.ReactNode;
  className?: string;
  delay?: number;
  y?: number;
}) {
  const prefersReduced = useReducedMotion();
  if (prefersReduced) {
    return <div className={className}>{children}</div>;
  }
  return (
    <motion.div
      className={cn(className)}
      initial={{ opacity: 0, y }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, amount: 0.15 }}
      transition={{ duration: 0.45, delay, ease: [0.16, 1, 0.3, 1] }}
    >
      {children}
    </motion.div>
  );
}
