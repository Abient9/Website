import { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  BookOpen,
  ChevronUp,
  Download,
  GraduationCap,
  Layers,
  Loader2,
  Shield,
  Terminal,
} from 'lucide-react';
import type { BookEntry, CommandEntry, ResearchSection } from '@/data/vaultData';
import {
  downloadCommandsDocx,
  downloadResearchSectionDocx,
} from '@/lib/exportNotesDocx';

interface DownloadOption {
  key: string;
  label: string;
  detail: string;
  icon: React.ReactNode;
  run: () => Promise<void>;
}

interface DownloadNotesButtonProps {
  tab: 'my-research' | 'commands';
  books: BookEntry[];
  commands: CommandEntry[];
}

/**
 * Fixed bottom-left "Download notes" button. The dropdown matches the
 * current tab: research sections on My Research, command groups on
 * Commands. Picking one combines all its notes into a single .docx.
 */
export function DownloadNotesButton({ tab, books, commands }: DownloadNotesButtonProps) {
  const [open, setOpen] = useState(false);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [error, setError] = useState('');
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setOpen(false);
    setError('');
  }, [tab]);

  useEffect(() => {
    if (!open) return;
    const onPointer = (e: PointerEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('pointerdown', onPointer);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onPointer);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const researchOption = (
    key: string,
    label: string,
    icon: React.ReactNode,
    section?: ResearchSection
  ): DownloadOption => {
    const selected = section ? books.filter((b) => b.section === section) : books;
    const notes = selected.reduce((sum, b) => sum + b.notes.length, 0);
    return {
      key,
      label,
      detail: `${selected.length} ${section === 'courses' ? 'course' : 'book'}${selected.length === 1 ? '' : 's'} · ${notes} note${notes === 1 ? '' : 's'}`,
      icon,
      run: () => downloadResearchSectionDocx(label, selected),
    };
  };

  const commandOption = (
    key: string,
    label: string,
    selected: CommandEntry[]
  ): DownloadOption => ({
    key,
    label,
    detail: `${selected.length} command${selected.length === 1 ? '' : 's'}`,
    icon: <Terminal className="h-4 w-4" />,
    run: () => downloadCommandsDocx(label === 'All Commands' ? 'Commands' : `${label} Commands`, selected),
  });

  const categories = Array.from(
    new Set(commands.map((c) => c.category.trim()).filter(Boolean))
  ).sort();

  const options: DownloadOption[] =
    tab === 'my-research'
      ? [
          researchOption('all', 'All Research', <Layers className="h-4 w-4" />),
          researchOption('cybersec', 'Cyber Security', <Shield className="h-4 w-4" />, 'cybersec'),
          researchOption('ethical-hacking', 'Ethical Hacking', <BookOpen className="h-4 w-4" />, 'ethical-hacking'),
          researchOption('courses', 'Courses', <GraduationCap className="h-4 w-4" />, 'courses'),
        ]
      : [
          commandOption('all', 'All Commands', commands),
          commandOption('windows', 'Windows', commands.filter((c) => c.os === 'windows')),
          commandOption('linux', 'Linux', commands.filter((c) => c.os === 'linux')),
          ...categories.map((category) =>
            commandOption(
              `cat-${category}`,
              category,
              commands.filter((c) => c.category.trim() === category)
            )
          ),
        ];

  const pick = async (option: DownloadOption) => {
    if (busyKey) return;
    setBusyKey(option.key);
    setError('');
    try {
      await option.run();
      setOpen(false);
    } catch {
      setError('Could not build the Word file. Try again.');
    } finally {
      setBusyKey(null);
    }
  };

  return (
    <div ref={rootRef} className="fixed bottom-5 left-5 z-50">
      <AnimatePresence>
        {open && (
          <motion.div
            initial={{ opacity: 0, y: 10, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 8, scale: 0.97 }}
            transition={{ duration: 0.18, ease: [0.23, 1, 0.32, 1] }}
            className="absolute bottom-full left-0 mb-2.5 w-64 origin-bottom-left overflow-hidden rounded-2xl border border-white/15 bg-[#0D0E12]/97 shadow-2xl backdrop-blur"
            role="menu"
            aria-label="Download notes as Word file"
          >
            <p className="border-b border-white/[0.07] px-4 py-2.5 font-mono-tech text-[10px] tracking-[0.12em] text-[#9CA3B0]">
              DOWNLOAD AS WORD (.DOCX)
            </p>
            <div className="max-h-[50dvh] overflow-y-auto py-1.5">
              {options.map((option) => (
                <button
                  key={option.key}
                  type="button"
                  role="menuitem"
                  disabled={busyKey !== null}
                  onClick={() => pick(option)}
                  className="flex w-full items-center gap-3 px-4 py-2.5 text-left transition-colors hover:bg-white/[0.05] disabled:opacity-60"
                >
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[#E11D2E]/35 bg-[#E11D2E]/12 text-[#FF4D58]">
                    {busyKey === option.key ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      option.icon
                    )}
                  </span>
                  <span className="min-w-0">
                    <span className="block truncate text-sm font-medium text-[#F3F4F6]">
                      {option.label}
                    </span>
                    <span className="block font-mono-tech text-[10px] text-[#9CA3B0]">
                      {option.detail}
                    </span>
                  </span>
                  <Download className="ml-auto h-3.5 w-3.5 shrink-0 text-[#9CA3B0]" />
                </button>
              ))}
            </div>
            {error && (
              <p className="border-t border-[#E11D2E]/30 px-4 py-2 text-xs text-[#FF6B6B]">
                {error}
              </p>
            )}
          </motion.div>
        )}
      </AnimatePresence>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-haspopup="menu"
        aria-expanded={open}
        className="btn-tactile flex items-center gap-2 rounded-full border border-[#E11D2E]/45 bg-[#0D0E12]/95 py-2.5 pl-4 pr-3 font-mono-tech text-[11px] font-semibold tracking-[0.06em] text-[#F3F4F6] shadow-[0_8px_28px_rgba(0,0,0,0.55)] backdrop-blur transition-colors hover:border-[#E11D2E]/70 hover:bg-[#14161D]"
      >
        <Download className="h-4 w-4 text-[#FF4D58]" />
        Download notes
        <ChevronUp
          className={`h-3.5 w-3.5 text-[#9CA3B0] transition-transform duration-200 ${open ? 'rotate-180' : ''}`}
        />
      </button>
    </div>
  );
}
