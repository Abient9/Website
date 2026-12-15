import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { X, BookPlus, GraduationCap } from 'lucide-react';
import type { BookEntry, ResearchSection } from '@/data/vaultData';

interface EntryModalProps {
  open: boolean;
  section: ResearchSection;
  onClose: () => void;
  onSave: (book: BookEntry) => void;
}

export function EntryModal({ open, section, onClose, onSave }: EntryModalProps) {
  const prefersReduced = useReducedMotion();
  const titleInputRef = useRef<HTMLInputElement>(null);

  const [title, setTitle] = useState('');

  useEffect(() => {
    if (!open) return;
    setTitle('');
    window.setTimeout(() => titleInputRef.current?.focus(), 60);
  }, [open, section]);

  useEffect(() => {
    if (!open) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKey);
    };
  }, [open, onClose]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;

    const today = new Date().toISOString().slice(0, 10);
    const book: BookEntry = {
      id: `book-${Date.now()}`,
      section,
      title: title.trim(),
      status: section === 'courses' ? 'In Progress' : 'Reading',
      notes: [],
      createdAt: today,
      updatedAt: today,
    };

    onSave(book);
    onClose();
  };

  const isCourse = section === 'courses';
  const sectionLabel = isCourse
    ? 'Courses'
    : section === 'ethical-hacking'
      ? 'Ethical Hacking'
      : 'Cyber Sec Research';
  const kindLabel = isCourse ? 'Course' : 'Book';

  if (typeof document === 'undefined') return null;

  return createPortal(
    <AnimatePresence>
      {open && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="add-book-modal-title"
        >
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.16 }}
            onClick={onClose}
            className="fixed inset-0 bg-black/80"
          />

          <motion.div
            initial={prefersReduced ? { opacity: 0 } : { opacity: 0, scale: 0.96, y: 12 }}
            animate={prefersReduced ? { opacity: 1 } : { opacity: 1, scale: 1, y: 0 }}
            exit={prefersReduced ? { opacity: 0 } : { opacity: 0, scale: 0.96, y: 6, transition: { duration: 0.15, ease: [0.16, 1, 0.3, 1] } }}
            transition={{ duration: 0.3, ease: [0.16, 1, 0.3, 1] }}
            className="relative z-10 flex max-h-[calc(100dvh-2rem)] w-full max-w-md flex-col overflow-hidden rounded-3xl border border-white/15 bg-[#0D0E12] shadow-2xl sm:max-h-[calc(100dvh-3rem)]"
          >
            <div className="flex shrink-0 items-center justify-between border-b border-white/10 px-6 py-4 sm:px-7">
              <div className="flex items-center gap-2.5">
                <span className="flex h-9 w-9 items-center justify-center rounded-xl border border-[#E11D2E]/40 bg-[#E11D2E]/15 text-[#FF4D58]">
                  {isCourse ? (
                    <GraduationCap className="h-4 w-4" />
                  ) : (
                    <BookPlus className="h-4 w-4" />
                  )}
                </span>
                <div>
                  <span className="block font-mono-tech text-[10px] tracking-[0.08em] text-[#FF4D58]">
                    Adding to: {sectionLabel}
                  </span>
                  <h3
                    id="add-book-modal-title"
                    className="font-display text-lg font-semibold text-[#F3F4F6]"
                  >
                    Add {kindLabel}
                  </h3>
                </div>
              </div>

              <button
                type="button"
                onClick={onClose}
                aria-label="Close modal"
                className="btn-tactile flex h-9 w-9 items-center justify-center rounded-full border border-white/12 bg-[#14161D] text-[#F3F4F6]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="flex min-h-0 flex-1 flex-col">
              <div className="flex-1 space-y-4 overflow-y-auto px-6 py-5 sm:px-7">
                <motion.div
                  initial={prefersReduced ? { opacity: 0 } : { opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.25, ease: [0.16, 1, 0.3, 1] }}
                >
                  <label
                    htmlFor="book-title-input"
                    className="mb-1.5 block font-mono-tech text-[11px] text-[#F3F4F6]"
                  >
                    {kindLabel.toUpperCase()} TITLE *
                  </label>
                  <input
                    id="book-title-input"
                    ref={titleInputRef}
                    type="text"
                    required
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    placeholder={isCourse ? 'Enter the course name (e.g. IBM Ethical Hacking)...' : 'Enter the book title...'}
                    className="w-full rounded-xl border border-white/15 bg-[#050507] px-3.5 py-2.5 text-sm text-[#F3F4F6] placeholder:text-[#9CA3B0]/60 focus:border-[#E11D2E]/60 focus:outline-none"
                  />
                </motion.div>

              </div>

              <div className="flex shrink-0 items-center justify-end gap-3 border-t border-white/10 bg-[#0D0E12] px-6 py-4 sm:px-7">
                <button
                  type="button"
                  onClick={onClose}
                  className="btn-tactile rounded-full border border-white/15 px-5 py-2.5 font-mono-tech text-xs text-[#9CA3B0] hover:text-[#F3F4F6]"
                >
                  CANCEL
                </button>
                <button
                  type="submit"
                  className="btn-tactile rounded-full bg-[#F3F4F6] px-6 py-2.5 font-mono-tech text-xs font-semibold text-[#050507] hover:bg-white"
                >
                  SAVE {kindLabel.toUpperCase()}
                </button>
              </div>
            </form>
          </motion.div>
        </div>
      )}
    </AnimatePresence>,
    document.body
  );
}
