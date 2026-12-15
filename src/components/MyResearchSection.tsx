import { AnimatePresence, motion } from 'motion/react';
import { SpotlightCard } from '@/components/SpotlightCard';
import {
  ShieldCheck,
  Terminal,
  BookPlus,
  BookOpen,
  GraduationCap,
  Plus,
  ArrowUpRight,
  Trash2,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import type { BookEntry, ResearchSection } from '@/data/vaultData';

interface MyResearchSectionProps {
  books: BookEntry[];
  onSelectBook: (book: BookEntry) => void;
  onOpenAddBook: (section: ResearchSection) => void;
  onDeleteBook: (id: string) => void;
  isReadOnly?: boolean;
}

const BOOK_STATUS_COLORS: Record<string, string> = {
  Reading: 'border-[#E11D2E]/50 bg-[#E11D2E]/15 text-[#FF4D58]',
  'In Progress': 'border-[#E11D2E]/50 bg-[#E11D2E]/15 text-[#FF4D58]',
  Completed: 'border-emerald-500/40 bg-emerald-500/10 text-emerald-300',
  Queued: 'border-white/15 bg-white/[0.05] text-[#9CA3B0]',
};

function BookCard({
  book,
  onSelect,
  onDelete,
  isReadOnly,
  index = 0,
}: {
  book: BookEntry;
  onSelect: (book: BookEntry) => void;
  onDelete: (id: string) => void;
  isReadOnly?: boolean;
  index?: number;
}) {
  const noteCount = book.notes.length;
  const noteLabel = `${noteCount} ${noteCount === 1 ? 'note' : 'notes'}`;
  const isCourse = book.section === 'courses';
  const statusLabel =
    isCourse && book.status === 'Reading' ? 'In Progress' : book.status;

  return (
    <SpotlightCard
      index={index}
      onClick={() => onSelect(book)}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          onSelect(book);
        }
      }}
      tabIndex={0}
      role="button"
      ariaLabel={`Open ${isCourse ? 'course' : 'book'} ${book.title}`}
      className="card-lift group cursor-pointer rounded-2xl border border-white/10 bg-[#14161D]/90 p-5 text-left focus-visible:outline-none"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-[#0D0E12] px-2.5 py-0.5 font-mono-tech text-[10px] tracking-[0.08em] text-[#FF4D58]">
          {isCourse ? (
            <GraduationCap className="h-3 w-3" />
          ) : (
            <BookOpen className="h-3 w-3" />
          )}
          {isCourse ? 'COURSE' : 'BOOK'}
        </span>

        <div className="flex items-center gap-2">
          <span
            className={cn(
              'rounded-full border px-2.5 py-0.5 font-mono-tech text-[10px] tracking-[0.06em]',
              BOOK_STATUS_COLORS[book.status] ?? BOOK_STATUS_COLORS.Reading
            )}
          >
            {statusLabel.toUpperCase()}
          </span>
          {!isReadOnly && (
            <button
              type="button"
              aria-label={`Delete ${book.title}`}
              onClick={(e) => {
                e.stopPropagation();
                onDelete(book.id);
              }}
              className="rounded-full border border-white/10 p-1 text-[#9CA3B0] transition-colors hover:border-[#E11D2E]/50 hover:text-[#FF4D58]"
            >
              <Trash2 className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      </div>

      <h4 className="mt-3 font-display text-lg font-semibold leading-snug tracking-[-0.015em] text-[#F3F4F6] group-hover:text-white">
        {book.title}
      </h4>


      <div className="mt-4 flex items-center justify-between border-t border-white/[0.06] pt-3 font-mono-tech text-[11px] text-[#9CA3B0]">
        <span>{noteLabel}</span>
        <span className="inline-flex items-center gap-1 transition-colors group-hover:text-[#F3F4F6]">
          OPEN <ArrowUpRight className="h-3.5 w-3.5" />
        </span>
      </div>
    </SpotlightCard>
  );
}

export function MyResearchSection({
  books,
  onSelectBook,
  onOpenAddBook,
  onDeleteBook,
  isReadOnly = false,
}: MyResearchSectionProps) {
  const cyberBooks = books.filter((b) => b.section === 'cybersec');
  const ethicalBooks = books.filter((b) => b.section === 'ethical-hacking');
  const courses = books.filter((b) => b.section === 'courses');

  const containerVariants = {
    hidden: {},
    visible: {
      transition: { staggerChildren: 0.04, delayChildren: 0.05 },
    },
  };

  const itemVariants = {
    hidden: { opacity: 0, y: 18 },
    visible: {
      opacity: 1,
      y: 0,
      transition: { duration: 0.36, ease: [0.23, 1, 0.32, 1] as const },
    },
  };

  const renderSection = (section: ResearchSection, title: string, items: BookEntry[]) => {
    const isEthical = section === 'ethical-hacking';
    const isCourses = section === 'courses';
    return (
      <section
        id={
          isCourses
            ? 'courses'
            : isEthical
              ? 'ethical-hacking'
              : 'cyber-sec-research'
        }
        aria-labelledby={`${section}-heading`}
        className={cn(
          'rounded-3xl border bg-[#0D0E12]/90 p-7 sm:p-8',
          isEthical || isCourses ? 'border-[#E11D2E]/30' : 'border-white/10'
        )}
      >
        <div className="flex flex-col gap-4 border-b border-white/[0.08] pb-6 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-3.5">
            <div
              className={cn(
                'flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl border',
                isEthical || isCourses
                  ? 'border-[#E11D2E]/40 bg-[#E11D2E]/15 text-[#FF4D58]'
                  : 'border-white/12 bg-[#14161D] text-[#FF4D58]'
              )}
            >
              {isCourses ? (
                <GraduationCap className="h-5 w-5" />
              ) : isEthical ? (
                <Terminal className="h-5 w-5" />
              ) : (
                <ShieldCheck className="h-5 w-5" />
              )}
            </div>
            <div className="flex items-center gap-3">
              <h3
                id={`${section}-heading`}
                className="font-display text-2xl font-semibold tracking-[-0.02em] text-[#F3F4F6]"
              >
                {title}
              </h3>
              <span className="rounded-full border border-white/12 bg-[#14161D] px-2.5 py-0.5 font-mono-tech text-[11px] text-[#9CA3B0]">
                {items.length}
              </span>
            </div>
          </div>

          {!isReadOnly && (
            <button
              type="button"
              onClick={() => onOpenAddBook(section)}
              className={cn(
                'btn-tactile flex items-center gap-1.5 self-start rounded-full border px-4 py-2 font-mono-tech text-[11px] sm:self-auto',
                isEthical || isCourses
                  ? 'border-[#E11D2E]/35 bg-[#E11D2E]/15 text-[#FF4D58] hover:bg-[#E11D2E]/25'
                  : 'border-white/15 bg-[#14161D] text-[#F3F4F6] hover:border-[#E11D2E]/50'
              )}
            >
              {isCourses ? (
                <Plus className="h-3.5 w-3.5" />
              ) : (
                <BookPlus className="h-3.5 w-3.5 text-[#FF4D58]" />
              )}
              {isCourses ? 'ADD COURSE' : 'ADD BOOK'}
            </button>
          )}
        </div>

        {items.length === 0 ? (
          <div className="mt-6 rounded-2xl border border-dashed border-white/10 bg-[#050507]/60 px-6 py-12 text-center">
            <p className="text-sm text-[#9CA3B0]">
              {isCourses ? 'No courses yet.' : `No books in ${title} yet.`}
            </p>
          </div>
        ) : (
          <motion.div layout className="mt-6 grid gap-4 md:grid-cols-2">
            <AnimatePresence initial={false}>
              {items.map((book, i) => (
                <BookCard
                  key={book.id}
                  book={book}
                  index={i}
                  onSelect={onSelectBook}
                  onDelete={onDeleteBook}
                  isReadOnly={isReadOnly}
                />
              ))}
            </AnimatePresence>
          </motion.div>
        )}
      </section>
    );
  };

  return (
    <motion.div
      variants={containerVariants}
      initial="hidden"
      animate="visible"
      className="mx-auto max-w-6xl px-6 pb-24 pt-28 sm:px-10"
    >
      <motion.div variants={itemVariants} className="mb-10">
        <h2 className="font-display text-[clamp(2rem,3.6vw,2.9rem)] font-semibold tracking-[-0.03em] text-[#F3F4F6]">
          My Research
        </h2>
      </motion.div>

      <div className="space-y-8">
        <motion.div variants={itemVariants}>
          {renderSection('cybersec', 'Cyber Sec Research', cyberBooks)}
        </motion.div>
        <motion.div variants={itemVariants}>
          {renderSection('ethical-hacking', 'Ethical Hacking', ethicalBooks)}
        </motion.div>
        <motion.div variants={itemVariants}>
          {renderSection('courses', 'Courses', courses)}
        </motion.div>
      </div>
    </motion.div>
  );
}
