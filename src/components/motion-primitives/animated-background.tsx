'use client';
import { cn } from '@/lib/utils';
import { AnimatePresence, motion, type Transition } from 'motion/react';
import { Children, cloneElement, type ReactElement, useEffect, useId, useState } from 'react';

export type AnimatedBackgroundProps = {
  children:
    | ReactElement<{ 'data-id': string; className?: string; children?: React.ReactNode }>[]
    | ReactElement<{ 'data-id': string; className?: string; children?: React.ReactNode }>;
  defaultValue?: string;
  value?: string;
  onValueChange?: (newActiveId: string | null) => void;
  className?: string;
  transition?: Transition;
  enableHover?: boolean;
};

export function AnimatedBackground({
  children,
  defaultValue,
  value,
  onValueChange,
  className,
  transition = { type: 'spring', bounce: 0.16, duration: 0.36 },
  enableHover = false,
}: AnimatedBackgroundProps) {
  const [internalId, setInternalId] = useState<string | null>(defaultValue ?? null);
  const uniqueId = useId();
  const activeId = value !== undefined ? value : internalId;

  const handleSetActiveId = (id: string | null) => {
    if (value === undefined) {
      setInternalId(id);
    }
    onValueChange?.(id);
  };

  useEffect(() => {
    if (defaultValue !== undefined && value === undefined) {
      setInternalId(defaultValue);
    }
  }, [defaultValue, value]);

  return Children.map(children, (child, index) => {
    if (!child) return null;
    const id = child.props['data-id'];

    const interactionProps = enableHover
      ? {
          onMouseEnter: () => handleSetActiveId(id),
          onMouseLeave: () => handleSetActiveId(null),
        }
      : {
          onClick: () => handleSetActiveId(id),
        };

    return cloneElement(
      child,
      {
        key: id ?? index,
        className: cn('relative inline-flex', child.props.className),
        'data-checked': activeId === id ? 'true' : 'false',
        ...interactionProps,
      } as Record<string, unknown>,
      <>
        <AnimatePresence initial={false}>
          {activeId === id && (
            <motion.div
              layoutId={`background-${uniqueId}`}
              className={cn('absolute inset-0', className)}
              transition={transition}
              initial={{ opacity: defaultValue || value ? 1 : 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
            />
          )}
        </AnimatePresence>
        <span className="relative z-10 inline-flex items-center gap-2">{child.props.children}</span>
      </>
    );
  });
}
