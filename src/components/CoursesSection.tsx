import { AnimatePresence, motion } from 'motion/react';
import { SpotlightCard } from '@/components/SpotlightCard';
import {
  GraduationCap,
  Plus,
  ArrowUpRight,
  Trash2,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import type { BookEntry } from '@/data/vaultData';

interface CoursesSectionProps {
  /** Course entries (stored like books, section === 'courses'). */
  courses: BookEntry[];
  onSelectCourse: (course: BookEntry) => void;
  onOpenAddCourse: () => void;
  onDeleteCourse: (id: string) => void;
  isReadOnly?: boolean;
}

const COURSE_STATUS_COLORS: Record<string, string> = {
  'In Progress': 'border-[#E11D2E]/50 bg-[#E11D2E]/15 text-[#FF4D58]',
  Reading: 'border-[#E11D2E]/50 bg-[#E11D2E]/15 text-[#FF4D58]',
  Completed: 'border-emerald-500/40 bg-emerald-500/10 text-emerald-300',
  Queued: 'border-white/15 bg-white/[0.05] text-[#9CA3B0]',
};

function CourseCard({
  course,
  onSelect,
  onDelete,
  isReadOnly,
  index = 0,
}: {
  course: BookEntry;
  onSelect: (course: BookEntry) => void;
  onDelete: (id: string) => void;
  isReadOnly?: boolean;
  index?: number;
}) {
  const noteCount = course.notes.length;
  const noteLabel = `${noteCount} ${noteCount === 1 ? 'note' : 'notes'}`;
  const statusLabel = course.status === 'Reading' ? 'In Progress' : course.status;

  return (
    <SpotlightCard
      index={index}
      onClick={() => onSelect(course)}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          onSelect(course);
        }
      }}
      tabIndex={0}
      role="button"
      ariaLabel={`Open course ${course.title}`}
      className="card-lift group cursor-pointer rounded-2xl border border-white/10 bg-[#14161D]/90 p-5 text-left focus-visible:outline-none"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-[#0D0E12] px-2.5 py-0.5 font-mono-tech text-[10px] tracking-[0.08em] text-[#FF4D58]">
          <GraduationCap className="h-3 w-3" />
          COURSE
        </span>

        <div className="flex items-center gap-2">
          <span
            className={cn(
              'rounded-full border px-2.5 py-0.5 font-mono-tech text-[10px] tracking-[0.06em]',
              COURSE_STATUS_COLORS[course.status] ?? COURSE_STATUS_COLORS.Queued
            )}
          >
            {statusLabel.toUpperCase()}
          </span>
          {!isReadOnly && (
            <button
              type="button"
              aria-label={`Delete ${course.title}`}
              onClick={(e) => {
                e.stopPropagation();
                onDelete(course.id);
              }}
              className="rounded-full border border-white/10 p-1 text-[#9CA3B0] transition-colors hover:border-[#E11D2E]/50 hover:text-[#FF4D58]"
            >
              <Trash2 className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      </div>

      <h4 className="mt-3 font-display text-lg font-semibold leading-snug tracking-[-0.015em] text-[#F3F4F6] group-hover:text-white">
        {course.title}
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

export function CoursesSection({
  courses,
  onSelectCourse,
  onOpenAddCourse,
  onDeleteCourse,
  isReadOnly = false,
}: CoursesSectionProps) {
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

  return (
    <motion.div
      variants={containerVariants}
      initial="hidden"
      animate="visible"
      className="mx-auto max-w-6xl px-6 pb-24 pt-28 sm:px-10"
    >
      <motion.div variants={itemVariants} className="mb-10">
        <h2 className="font-display text-[clamp(2rem,3.6vw,2.9rem)] font-semibold tracking-[-0.03em] text-[#F3F4F6]">
          Courses
        </h2>
        <p className="mt-2 max-w-xl text-sm leading-relaxed text-[#9CA3B0]">
          Every course you are taking, with your notes and research inside it.
        </p>
      </motion.div>

      <motion.div variants={itemVariants}>
        <section
          id="courses"
          aria-labelledby="courses-heading"
          className="rounded-3xl border border-[#E11D2E]/30 bg-[#0D0E12]/90 p-7 sm:p-8"
        >
          <div className="flex flex-col gap-4 border-b border-white/[0.08] pb-6 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-center gap-3.5">
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl border border-[#E11D2E]/40 bg-[#E11D2E]/15 text-[#FF4D58]">
                <GraduationCap className="h-5 w-5" />
              </div>
              <div className="flex items-center gap-3">
                <h3
                  id="courses-heading"
                  className="font-display text-2xl font-semibold tracking-[-0.02em] text-[#F3F4F6]"
                >
                  My Courses
                </h3>
                <span className="rounded-full border border-white/12 bg-[#14161D] px-2.5 py-0.5 font-mono-tech text-[11px] text-[#9CA3B0]">
                  {courses.length}
                </span>
              </div>
            </div>

            {!isReadOnly && (
              <button
                type="button"
                onClick={onOpenAddCourse}
                className="btn-tactile flex items-center gap-1.5 self-start rounded-full border border-[#E11D2E]/35 bg-[#E11D2E]/15 px-4 py-2 font-mono-tech text-[11px] text-[#FF4D58] hover:bg-[#E11D2E]/25 sm:self-auto"
              >
                <Plus className="h-3.5 w-3.5" />
                ADD COURSE
              </button>
            )}
          </div>

          {courses.length === 0 ? (
            <div className="mt-6 rounded-2xl border border-dashed border-white/10 bg-[#050507]/60 px-6 py-12 text-center">
              <p className="text-sm text-[#9CA3B0]">
                No courses yet. Add your first course and keep its notes inside it.
              </p>
              {!isReadOnly && (
                <button
                  type="button"
                  onClick={onOpenAddCourse}
                  className="btn-tactile mt-4 inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-[#14161D] px-4 py-2 font-mono-tech text-[11px] text-[#F3F4F6] hover:border-[#E11D2E]/50"
                >
                  <Plus className="h-3.5 w-3.5 text-[#FF4D58]" />
                  Add course
                </button>
              )}
            </div>
          ) : (
            <motion.div layout className="mt-6 grid gap-4 md:grid-cols-2">
              <AnimatePresence initial={false}>
                {courses.map((course, i) => (
                  <CourseCard
                    key={course.id}
                    course={course}
                    index={i}
                    onSelect={onSelectCourse}
                    onDelete={onDeleteCourse}
                    isReadOnly={isReadOnly}
                  />
                ))}
              </AnimatePresence>
            </motion.div>
          )}
        </section>
      </motion.div>
    </motion.div>
  );
}
