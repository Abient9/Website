// Shared motion language for Cyber Vault (Job 2).
// Sources: impeccable/animate.md timing table + cubic-bezier(0.16,1,0.3,1);
// taste/motion.md tokens (150ms hover-in, 120ms out, 90ms press, 240ms slide).
// The user's brief overrides taste on three points only (scroll reveal,
// hero-video parallax, layoutId gliding pills); everywhere else these
// tokens follow the skills: transform + opacity only, exits faster than
// entrances, no bounce/elastic by reflex.
export const EASE = [0.16, 1, 0.3, 1] as const;
export const EASE_OUT = [0.23, 1, 0.32, 1] as const;

export const DUR = {
  feedback: 0.12, // 100-150ms immediate feedback
  routine: 0.24, // 150-300ms routine state change
  layout: 0.4, // 300-500ms layout / overlay / view transition
  tab: 0.21, // tab switch (must stay under 450ms total)
} as const;

/** Stagger step for lists; cap total delay by capping the index at 8. */
export const staggerDelay = (index: number, step = 0.04) =>
  Math.min(index, 8) * step;

/** Spring used by gliding pills (nav, auth tabs, tool modes). */
export const PILL_SPRING = {
  type: 'spring' as const,
  stiffness: 460,
  damping: 32,
  mass: 0.65,
};
