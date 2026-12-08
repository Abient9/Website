'use client';
import { useEffect, useRef, useState } from 'react';
import { motion, useReducedMotion, type MotionProps } from 'motion/react';

export type TextScrambleProps = {
  children: string;
  duration?: number;
  speed?: number;
  characterSet?: string;
  as?: React.ElementType;
  className?: string;
  trigger?: boolean;
  onScrambleComplete?: () => void;
} & MotionProps;

const defaultChars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789/_#:';

// BUG FIX: motion.create() used to be called INSIDE the component body, so
// every render created a brand-new motion component type and React
// unmounted/remounted the element — restarting the scramble interval from
// scratch. HeroVideoBanner re-renders constantly (the terminal ticker
// updates every ~45ms, scroll progress updates), so the headline scramble
// restarted over and over and never settled — random letters kept jittering
// towards the end. These module-level components are created exactly once,
// so re-renders only update props/text and the interval runs to completion.
const MOTION_P = motion.create('p');
const MOTION_SPAN = motion.create('span');
const MOTION_DIV = motion.create('div');

function getMotionComponent(tag: React.ElementType) {
  if (tag === 'span') return MOTION_SPAN;
  if (tag === 'div') return MOTION_DIV;
  if (tag === 'p') return MOTION_P;
  // Any other tag (not used in the app today): fall back to a fresh
  // motion component for that tag. String tags could be cached the same
  // way; custom components are returned as-is via motion.create.
  return typeof tag === 'string'
    ? motion.create(tag as 'p')
    : (motion.create(tag as never) as typeof MOTION_P);
}

export function TextScramble({
  children,
  duration = 0.65,
  speed = 0.035,
  characterSet = defaultChars,
  className,
  as: Component = 'p',
  trigger = true,
  onScrambleComplete,
  ...props
}: TextScrambleProps) {
  const prefersReduced = useReducedMotion();
  // Stable component identity across renders — see the module-level cache
  // above. Never call motion.create() here.
  const MotionComponent = getMotionComponent(Component);
  const [displayText, setDisplayText] = useState(children);
  const timerRef = useRef<number | null>(null);
  // Keep the callback in a ref so a new onScrambleComplete identity does
  // not re-trigger the effect and restart the scramble.
  const onCompleteRef = useRef(onScrambleComplete);
  onCompleteRef.current = onScrambleComplete;

  useEffect(() => {
    if (prefersReduced || !trigger) {
      setDisplayText(children);
      return;
    }

    const text = children;
    const steps = Math.max(1, Math.floor(duration / speed));
    let step = 0;

    if (timerRef.current) window.clearInterval(timerRef.current);

    timerRef.current = window.setInterval(() => {
      let scrambled = '';
      const progress = step / steps;

      for (let i = 0; i < text.length; i++) {
        if (text[i] === ' ') {
          scrambled += ' ';
          continue;
        }
        if (progress * text.length > i) {
          scrambled += text[i];
        } else {
          scrambled += characterSet[Math.floor(Math.random() * characterSet.length)];
        }
      }

      setDisplayText(scrambled);
      step++;

      if (step > steps) {
        if (timerRef.current) window.clearInterval(timerRef.current);
        timerRef.current = null;
        // Set the final text exactly once, then stop. No further updates
        // after this — the line stays resolved while the parent keeps
        // re-rendering (terminal ticker, scroll).
        setDisplayText(text);
        onCompleteRef.current?.();
      }
    }, speed * 1000);

    return () => {
      if (timerRef.current) window.clearInterval(timerRef.current);
      timerRef.current = null;
    };
  }, [children, duration, speed, characterSet, trigger, prefersReduced]);

  return (
    <MotionComponent className={className} {...props}>
      {displayText}
    </MotionComponent>
  );
}
