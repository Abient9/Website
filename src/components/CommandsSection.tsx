import { useState, useEffect } from 'react';
import { createPortal } from 'react-dom';
import {
  Terminal,
  Monitor,
  Plus,
  Trash2,
  Edit3,
  X,
  Save,
} from 'lucide-react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { cn } from '@/lib/utils';
import { SpotlightCard } from '@/components/SpotlightCard';
import { CopyButton } from '@/components/CopyButton';
import type { CommandEntry, CommandOS } from '@/data/vaultData';
import { RichTextEditor, RichTextView } from '@/components/RichTextEditor';
import { isRichTextEmpty, sanitizeRichText } from '@/lib/richText';

interface CommandsSectionProps {
  commands: CommandEntry[];
  onAddCommand: (cmd: CommandEntry) => void;
  onUpdateCommand: (cmd: CommandEntry) => void;
  onDeleteCommand: (id: string) => void;
  isReadOnly?: boolean;
}

function CommandCard({
  entry,
  onUpdate,
  onDelete,
  isReadOnly,
  index = 0,
}: {
  entry: CommandEntry;
  onUpdate: (cmd: CommandEntry) => void;
  onDelete: (id: string) => void;
  isReadOnly?: boolean;
  index?: number;
}) {
  const [editingNote, setEditingNote] = useState(false);
  const [noteDraft, setNoteDraft] = useState(entry.notes);

  useEffect(() => {
    setNoteDraft(entry.notes);
  }, [entry.notes]);

  const handleSaveNote = () => {
    onUpdate({
      ...entry,
      notes: isRichTextEmpty(noteDraft) ? '' : sanitizeRichText(noteDraft),
      updatedAt: new Date().toISOString().slice(0, 10),
    });
    setEditingNote(false);
  };

  return (
    <SpotlightCard index={index} className="card-lift rounded-2xl border border-[#50E8F4]/10 bg-[#00202A]/90 p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="font-mono-tech text-[11px] tracking-[0.08em] text-[#50E8F4]">
          {entry.category}
        </span>
        <div className="flex items-center gap-2">
        {!isReadOnly && (
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setEditingNote((prev) => !prev)}
              aria-label={`Edit notes for ${entry.title}`}
              className="btn-tactile flex items-center gap-1 rounded-full border border-[#50E8F4]/10 bg-[#001619] px-2.5 py-1 font-mono-tech text-[10px] text-[#8FB8C4] hover:text-[#C7F8FE]"
            >
              {editingNote ? <X className="h-3 w-3" /> : <Edit3 className="h-3 w-3" />}
              {editingNote ? 'CANCEL' : 'EDIT NOTE'}
            </button>
            <button
              type="button"
              onClick={() => onDelete(entry.id)}
              aria-label={`Delete command ${entry.title}`}
              className="rounded-full border border-[#50E8F4]/10 p-1 text-[#8FB8C4] transition-colors hover:border-[#50E8F4]/50 hover:text-[#50E8F4]"
            >
              <Trash2 className="h-3.5 w-3.5" />
            </button>
          </div>
        )}
        </div>
      </div>

      <h4 className="mt-2.5 font-display text-lg font-semibold text-[#C7F8FE]">{entry.title}</h4>

      <div className="mt-3 flex items-center justify-between gap-3 rounded-xl border border-white/[0.08] bg-[#001619] p-3">
        <code className="overflow-x-auto whitespace-pre-wrap break-all font-mono-tech text-xs text-[#C7F8FE]">
          {entry.command}
        </code>
        <CopyButton text={entry.command} label={`Copy ${entry.title}`} />
      </div>

      {editingNote ? (
        <div className="mt-3 space-y-2">
          <RichTextEditor
            value={noteDraft}
            onChange={setNoteDraft}
            placeholder="Notes for this command..."
            minHeightClass="min-h-[110px]"
            ariaLabel="Command note"
          />
          <div className="flex justify-end">
            <button
              type="button"
              onClick={handleSaveNote}
              className="btn-tactile flex items-center gap-1.5 rounded-full bg-[#C7F8FE] px-3.5 py-1.5 font-mono-tech text-[10px] font-semibold text-[#001619]"
            >
              <Save className="h-3 w-3" />
              SAVE NOTE
            </button>
          </div>
        </div>
      ) : (
        <RichTextView content={entry.notes} className="mt-3" />
      )}
    </SpotlightCard>
  );
}

export function CommandsSection({
  commands,
  onAddCommand,
  onUpdateCommand,
  onDeleteCommand,
  isReadOnly = false,
}: CommandsSectionProps) {
  const prefersReduced = useReducedMotion();
  const [modalOpen, setModalOpen] = useState(false);

  const [newOs, setNewOs] = useState<CommandOS>('windows');
  const [newTitle, setNewTitle] = useState('');
  const [newCategory, setNewCategory] = useState('GENERAL');
  const [newCommand, setNewCommand] = useState('');
  const [newNotes, setNewNotes] = useState('');

  // Lock page scroll while Add Command modal is open
  useEffect(() => {
    if (!modalOpen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setModalOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKey);
    };
  }, [modalOpen]);

  const windowsCmds = commands.filter((c) => c.os === 'windows');
  const linuxCmds = commands.filter((c) => c.os === 'linux');

  const openModalFor = (os: CommandOS) => {
    setNewOs(os);
    setNewTitle('');
    setNewCategory('GENERAL');
    setNewCommand('');
    setNewNotes('');
    setModalOpen(true);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTitle.trim() || !newCommand.trim()) return;
    onAddCommand({
      id: `cmd-${Date.now()}`,
      os: newOs,
      title: newTitle.trim(),
      category: newCategory.trim().toUpperCase() || 'GENERAL',
      command: newCommand.trim(),
      notes: isRichTextEmpty(newNotes) ? '' : sanitizeRichText(newNotes),
      updatedAt: new Date().toISOString().slice(0, 10),
    });
    setModalOpen(false);
  };

  const renderOsSection = (os: CommandOS, items: CommandEntry[]) => {
    const isLinux = os === 'linux';
    return (
      <section
        id={isLinux ? 'linux-commands' : 'windows-commands'}
        aria-labelledby={`${os}-commands-heading`}
        className={cn(
          'rounded-3xl border bg-[#001619]/90 p-7 sm:p-8',
          isLinux ? 'border-[#50E8F4]/30' : 'border-[#50E8F4]/10'
        )}
      >
        <div className="flex flex-col gap-4 border-b border-white/[0.08] pb-6 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-3.5">
            <div
              className={cn(
                'flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl border',
                isLinux
                  ? 'border-[#50E8F4]/40 bg-[#50E8F4]/15 text-[#50E8F4]'
                  : 'border-white/12 bg-[#00202A] text-[#50E8F4]'
              )}
            >
              {isLinux ? <Terminal className="h-5 w-5" /> : <Monitor className="h-5 w-5" />}
            </div>
            <div className="flex items-center gap-3">
              <h3
                id={`${os}-commands-heading`}
                className="font-display text-2xl font-semibold tracking-[-0.02em] text-[#C7F8FE]"
              >
                {isLinux ? 'Linux Commands' : 'Windows Commands'}
              </h3>
              <span className="rounded-full border border-white/12 bg-[#00202A] px-2.5 py-0.5 font-mono-tech text-[11px] text-[#8FB8C4]">
                {items.length}
              </span>
            </div>
          </div>

          {!isReadOnly && (
            <button
              type="button"
              onClick={() => openModalFor(os)}
              className="btn-tactile flex items-center gap-1.5 self-start rounded-full border border-[#50E8F4]/15 bg-[#00202A] px-4 py-2 font-mono-tech text-[11px] text-[#C7F8FE] hover:border-[#50E8F4]/50 sm:self-auto"
            >
              <Plus className="h-3.5 w-3.5 text-[#50E8F4]" />
              ADD COMMAND
            </button>
          )}
        </div>

        {items.length === 0 ? (
          <div className="mt-6 rounded-2xl border border-dashed border-[#50E8F4]/10 bg-[#001619]/60 px-6 py-12 text-center">
            <p className="text-sm text-[#8FB8C4]">
              No {isLinux ? 'Linux' : 'Windows'} commands yet.
            </p>
          </div>
        ) : (
          <motion.div layout className="mt-6 grid gap-4 md:grid-cols-2">
            <AnimatePresence initial={false}>
              {items.map((item, i) => (
                <CommandCard
                  key={item.id}
                  entry={item}
                  index={i}
                  onUpdate={onUpdateCommand}
                  onDelete={onDeleteCommand}
                  isReadOnly={isReadOnly}
                />
              ))}
            </AnimatePresence>
          </motion.div>
        )}
      </section>
    );
  };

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
        <h2 className="font-display text-[clamp(2rem,3.6vw,2.9rem)] font-semibold tracking-[-0.03em] text-[#C7F8FE]">
          Commands
        </h2>
      </motion.div>

      <div className="space-y-8">
        <motion.div variants={itemVariants}>{renderOsSection('windows', windowsCmds)}</motion.div>
        <motion.div variants={itemVariants}>{renderOsSection('linux', linuxCmds)}</motion.div>
      </div>

      {typeof document !== 'undefined' &&
        createPortal(
          <AnimatePresence>
            {modalOpen && (
              <div
                className="fixed inset-0 z-50 flex items-center justify-center p-4"
                role="dialog"
                aria-modal="true"
                aria-labelledby="add-cmd-title"
              >
                <motion.div
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  onClick={() => setModalOpen(false)}
                  className="fixed inset-0 bg-black/80"
                />

                <motion.div
                  initial={prefersReduced ? { opacity: 0 } : { opacity: 0, scale: 0.96, y: 12 }}
                  animate={prefersReduced ? { opacity: 1 } : { opacity: 1, scale: 1, y: 0 }}
                  exit={prefersReduced ? { opacity: 0 } : { opacity: 0, scale: 0.96, y: 6, transition: { duration: 0.15, ease: [0.16, 1, 0.3, 1] } }}
                  transition={{ duration: 0.3, ease: [0.16, 1, 0.3, 1] }}
                  className="relative z-10 flex max-h-[calc(100dvh-2rem)] w-full max-w-2xl flex-col overflow-hidden rounded-3xl border border-[#50E8F4]/15 bg-[#001619] shadow-2xl sm:max-h-[calc(100dvh-3rem)]"
                >
                  <div className="flex shrink-0 items-center justify-between border-b border-[#50E8F4]/10 px-6 py-4 sm:px-7">
                    <h3 id="add-cmd-title" className="font-display text-lg font-semibold text-[#C7F8FE]">
                      Add Command &amp; Note
                    </h3>
                    <button
                      type="button"
                      onClick={() => setModalOpen(false)}
                      aria-label="Close modal"
                      className="btn-tactile flex h-9 w-9 items-center justify-center rounded-full border border-white/12 bg-[#00202A] text-[#C7F8FE]"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  </div>

                  <form onSubmit={handleSubmit} className="flex min-h-0 flex-1 flex-col">
                    <div className="flex-1 space-y-4 overflow-y-auto px-6 py-5 sm:px-7">
                      <div className="grid gap-3 sm:grid-cols-2">
                        <div>
                          <label className="mb-1.5 block font-mono-tech text-[11px] text-[#8FB8C4]">
                            OS SECTION
                          </label>
                          <select
                            value={newOs}
                            onChange={(e) => setNewOs(e.target.value as CommandOS)}
                            className="w-full rounded-xl border border-white/12 bg-[#001619] px-3 py-2.5 text-sm text-[#C7F8FE] focus:border-[#50E8F4]/60 focus:outline-none"
                          >
                            <option value="windows">Windows Commands</option>
                            <option value="linux">Linux Commands</option>
                          </select>
                        </div>
                        <div>
                          <label className="mb-1.5 block font-mono-tech text-[11px] text-[#8FB8C4]">
                            CATEGORY
                          </label>
                          <input
                            type="text"
                            value={newCategory}
                            onChange={(e) => setNewCategory(e.target.value)}
                            className="w-full rounded-xl border border-white/12 bg-[#001619] px-3 py-2.5 text-sm text-[#C7F8FE] focus:border-[#50E8F4]/60 focus:outline-none"
                          />
                        </div>
                      </div>

                      <div>
                        <label className="mb-1.5 block font-mono-tech text-[11px] text-[#C7F8FE]">
                          COMMAND TITLE *
                        </label>
                        <input
                          type="text"
                          required
                          value={newTitle}
                          onChange={(e) => setNewTitle(e.target.value)}
                          placeholder="Enter command title..."
                          className="w-full rounded-xl border border-[#50E8F4]/15 bg-[#001619] px-3.5 py-2.5 text-sm text-[#C7F8FE] focus:border-[#50E8F4]/60 focus:outline-none"
                        />
                      </div>

                      <div>
                        <label className="mb-1.5 block font-mono-tech text-[11px] text-[#C7F8FE]">
                          CLI COMMAND *
                        </label>
                        <textarea
                          required
                          rows={2}
                          value={newCommand}
                          onChange={(e) => setNewCommand(e.target.value)}
                          placeholder="Enter command..."
                          className="w-full rounded-xl border border-[#50E8F4]/15 bg-[#001619] px-3.5 py-2.5 font-mono-tech text-xs text-[#C7F8FE] focus:border-[#50E8F4]/60 focus:outline-none"
                        />
                      </div>

                      <div>
                        <label className="mb-1.5 block font-mono-tech text-[11px] text-[#8FB8C4]">
                          NOTES
                        </label>
                        <RichTextEditor
                          value={newNotes}
                          onChange={setNewNotes}
                          placeholder="Optional notes for this command..."
                          minHeightClass="min-h-[110px]"
                          ariaLabel="New command notes"
                        />
                      </div>
                    </div>

                    <div className="flex shrink-0 justify-end gap-3 border-t border-[#50E8F4]/10 bg-[#001619] px-6 py-4 sm:px-7">
                      <button
                        type="button"
                        onClick={() => setModalOpen(false)}
                        className="btn-tactile rounded-full border border-[#50E8F4]/15 px-5 py-2.5 font-mono-tech text-xs text-[#8FB8C4]"
                      >
                        CANCEL
                      </button>
                      <button
                        type="submit"
                        className="btn-tactile rounded-full bg-[#C7F8FE] px-6 py-2.5 font-mono-tech text-xs font-semibold text-[#001619] hover:bg-white"
                      >
                        SAVE COMMAND
                      </button>
                    </div>
                  </form>
                </motion.div>
              </div>
            )}
          </AnimatePresence>,
          document.body
        )}
    </motion.div>
  );
}
