import { useEffect, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import {
  X,
  BookOpen,
  GraduationCap,
  Plus,
  Edit3,
  Trash2,
  ChevronDown,
} from 'lucide-react';
import type { BookEntry, BookNote, BookStatus } from '@/data/vaultData';
import { RichTextEditor, RichTextView } from '@/components/RichTextEditor';
import { isRichTextEmpty, sanitizeRichText } from '@/lib/richText';

interface EntryDrawerProps {
  book: BookEntry | null;
  initialExpandedNoteId?: string | null;
  onClose: () => void;
  onStatusChange: (bookId: string, status: BookStatus) => void;
  onAddNote: (bookId: string, note: Omit<BookNote, 'id' | 'createdAt' | 'updatedAt'>) => void;
  onUpdateNote: (
    bookId: string,
    noteId: string,
    patch: { title: string; content: string; code?: string }
  ) => void;
  onDeleteNote: (bookId: string, noteId: string) => void;
  isReadOnly?: boolean;
}

export function EntryDrawer({
  book,
  initialExpandedNoteId,
  onClose,
  onStatusChange,
  onAddNote,
  onUpdateNote,
  onDeleteNote,
  isReadOnly = false,
}: EntryDrawerProps) {
  const prefersReduced = useReducedMotion();
  const isCourse = book?.section === 'courses';
  const kindLabel = isCourse ? 'course' : 'book';

  // Inline Add Note form state
  const [addingNote, setAddingNote] = useState(false);
  const [newTitle, setNewTitle] = useState('');
  const [newContent, setNewContent] = useState('');
  const [showNewCode, setShowNewCode] = useState(false);
  const [newCode, setNewCode] = useState('');

  // Expanded & editing note state
  const [expandedNoteId, setExpandedNoteId] = useState<string | null>(null);
  const [editingNoteId, setEditingNoteId] = useState<string | null>(null);
  const [editTitle, setEditTitle] = useState('');
  const [editContent, setEditContent] = useState('');
  const [showEditCode, setShowEditCode] = useState(false);
  const [editCode, setEditCode] = useState('');


  useEffect(() => {
    if (!book) return;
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
  }, [book, onClose]);

  useEffect(() => {
    if (!book) {
      setAddingNote(false);
      setEditingNoteId(null);
      setExpandedNoteId(null);
      return;
    }
    setAddingNote(false);
    setEditingNoteId(null);
    setExpandedNoteId(initialExpandedNoteId ?? null);
  }, [book?.id, initialExpandedNoteId]);

  const resetAddForm = () => {
    setAddingNote(false);
    setNewTitle('');
    setNewContent('');
    setShowNewCode(false);
    setNewCode('');
  };

  const handleSaveNewNote = (e: React.FormEvent) => {
    e.preventDefault();
    if (!book || !newTitle.trim()) return;
    onAddNote(book.id, {
      title: newTitle.trim(),
      content: isRichTextEmpty(newContent) ? '' : sanitizeRichText(newContent),
      code: showNewCode && newCode.trim() ? newCode.trim() : undefined,
    });
    resetAddForm();
  };

  const startEditNote = (note: BookNote) => {
    setExpandedNoteId(note.id);
    setEditingNoteId(note.id);
    setEditTitle(note.title);
    setEditContent(note.content);
    setShowEditCode(Boolean(note.code));
    setEditCode(note.code ?? '');
  };

  const handleSaveEditNote = (e: React.FormEvent, noteId: string) => {
    e.preventDefault();
    if (!book || !editTitle.trim()) return;
    onUpdateNote(book.id, noteId, {
      title: editTitle.trim(),
      content: isRichTextEmpty(editContent) ? '' : sanitizeRichText(editContent),
      code: showEditCode && editCode.trim() ? editCode.trim() : undefined,
    });
    setEditingNoteId(null);
  };

  return (
    <AnimatePresence>
      {book && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6"
          role="dialog"
          aria-modal="true"
          aria-labelledby="drawer-book-title"
        >
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.18 }}
            onClick={onClose}
            className="fixed inset-0 bg-black/75"
          />

          <motion.aside
            initial={prefersReduced ? { opacity: 0 } : { opacity: 0, y: 28, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={prefersReduced ? { opacity: 0 } : { opacity: 0, y: 18, scale: 0.98 }}
            transition={prefersReduced ? { duration: 0.12 } : { type: 'spring', stiffness: 300, damping: 30 }}
            className="relative z-10 flex max-h-[94dvh] w-full max-w-4xl flex-col overflow-y-auto rounded-3xl border border-white/12 bg-[#0D0E12] p-6 shadow-2xl sm:p-8"
          >
            {/* Header */}
            <div className="flex items-start justify-between gap-4 border-b border-white/10 pb-5">
              <div className="flex items-center gap-2.5">
                <span className="flex h-9 w-9 items-center justify-center rounded-xl border border-[#E11D2E]/40 bg-[#E11D2E]/15 text-[#FF4D58]">
                  {isCourse ? (
                    <GraduationCap className="h-4 w-4" />
                  ) : (
                    <BookOpen className="h-4 w-4" />
                  )}
                </span>
                <div>
                  <span className="block font-mono-tech text-[11px] tracking-[0.1em] text-[#FF4D58]">
                    {book.section === 'courses'
                      ? 'COURSES // COURSE'
                      : book.section === 'cybersec'
                        ? 'CYBER SEC RESEARCH // BOOK'
                        : 'ETHICAL HACKING // BOOK'}
                  </span>
                  <span className="font-mono-tech text-[11px] text-[#9CA3B0]">
                    UPDATED {book.updatedAt}
                  </span>
                </div>
              </div>

              <button
                type="button"
                onClick={onClose}
                aria-label={`Close ${kindLabel}`}
                className="btn-tactile flex h-9 w-9 items-center justify-center rounded-full border border-white/12 bg-[#14161D] text-[#F3F4F6]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* Book Details & Status */}
            <div className="mt-6 space-y-5">
              <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-start">
                <div>
                  <h3
                    id="drawer-book-title"
                    className="font-display text-2xl font-semibold tracking-[-0.02em] text-[#F3F4F6]"
                  >
                    {book.title}
                  </h3>

                </div>

                <div className="shrink-0">
                  <label
                    htmlFor="drawer-book-status"
                    className="mb-1 block font-mono-tech text-[10px] text-[#9CA3B0]"
                  >
                    STATUS
                  </label>
                  <select
                    id="drawer-book-status"
                    value={
                      isCourse && book.status === 'Reading'
                        ? 'In Progress'
                        : book.status
                    }
                    disabled={isReadOnly}
                    onChange={(e) => onStatusChange(book.id, e.target.value as BookStatus)}
                    className="rounded-xl border border-white/15 bg-[#050507] px-3 py-2 font-mono-tech text-xs text-[#F3F4F6] focus:border-[#E11D2E]/60 focus:outline-none disabled:opacity-60 disabled:cursor-not-allowed"
                  >
                    {isCourse ? (
                      <option value="In Progress">In Progress</option>
                    ) : (
                      <option value="Reading">Reading</option>
                    )}
                    <option value="Queued">Queued</option>
                    <option value="Completed">Completed</option>
                  </select>
                </div>
              </div>

              {/* Notes Header */}
              <div className="flex items-center justify-between border-t border-white/10 pt-5">
                <h4 className="font-display text-lg font-semibold text-[#F3F4F6]">
                  Notes ({book.notes.length})
                </h4>
                {!isReadOnly && !addingNote && (
                  <button
                    type="button"
                    onClick={() => setAddingNote(true)}
                    className="btn-tactile flex items-center gap-1.5 rounded-full border border-[#E11D2E]/40 bg-[#E11D2E]/15 px-3.5 py-1.5 font-mono-tech text-[11px] text-[#FF4D58] hover:bg-[#E11D2E]/25"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    ADD NOTE
                  </button>
                )}
              </div>

              {/* Inline Add Note Form */}
              <AnimatePresence>
                {addingNote && (
                  <motion.form
                    initial={prefersReduced ? { opacity: 0 } : { opacity: 0, height: 0, y: -8, scale: 0.99 }}
                    animate={{ opacity: 1, height: 'auto', y: 0, scale: 1 }}
                    exit={prefersReduced ? { opacity: 0 } : { opacity: 0, height: 0, y: -8, scale: 0.99 }}
                    transition={{ duration: 0.32, ease: [0.32, 0.72, 0, 1] }}
                    onSubmit={handleSaveNewNote}
                    className="space-y-3 overflow-hidden rounded-2xl border border-[#E11D2E]/35 bg-[#14161D] p-4"
                  >
                    <div>
                      <label
                        htmlFor="inline-note-title"
                        className="mb-1 block font-mono-tech text-[10px] text-[#F3F4F6]"
                      >
                        TITLE *
                      </label>
                      <input
                        id="inline-note-title"
                        type="text"
                        required
                        autoFocus
                        value={newTitle}
                        onChange={(e) => setNewTitle(e.target.value)}
                        placeholder="Note title..."
                        className="w-full rounded-xl border border-white/15 bg-[#050507] px-3 py-2 text-sm text-[#F3F4F6] placeholder:text-[#9CA3B0]/60 focus:border-[#E11D2E]/60 focus:outline-none"
                      />
                    </div>

                    <div>
                      <span className="mb-1 block font-mono-tech text-[10px] text-[#9CA3B0]">
                        CONTENT
                      </span>
                      <RichTextEditor
                        value={newContent}
                        onChange={setNewContent}
                        placeholder="Write your notes... use the toolbar for headings, bold, lists and more."
                        minHeightClass="min-h-[220px]"
                        ariaLabel="New note content"
                      />
                    </div>

                    <div className="flex items-center justify-end gap-2 pt-1">
                      <button
                        type="button"
                        onClick={resetAddForm}
                        className="btn-tactile rounded-full border border-white/15 px-4 py-1.5 font-mono-tech text-[11px] text-[#9CA3B0] hover:text-[#F3F4F6]"
                      >
                        Cancel
                      </button>
                      <button
                        type="submit"
                        className="btn-tactile rounded-full bg-[#F3F4F6] px-4 py-1.5 font-mono-tech text-[11px] font-semibold text-[#050507] hover:bg-white"
                      >
                        Save note
                      </button>
                    </div>
                  </motion.form>
                )}
              </AnimatePresence>

              {/* Notes List or Empty State */}
              {book.notes.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-white/12 bg-[#050507]/60 px-6 py-10 text-center">
                  <p className="text-sm text-[#9CA3B0]">
                    No notes in this {kindLabel} yet.
                  </p>
                  {!isReadOnly && !addingNote && (
                    <button
                      type="button"
                      onClick={() => setAddingNote(true)}
                      className="btn-tactile mt-4 inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-[#14161D] px-4 py-2 font-mono-tech text-[11px] text-[#F3F4F6] hover:border-[#E11D2E]/50"
                    >
                      <Plus className="h-3.5 w-3.5 text-[#FF4D58]" />
                      Add note
                    </button>
                  )}
                </div>
              ) : (
                <div className="space-y-3">
                  {book.notes.map((note, i) => {
                    const isExpanded = expandedNoteId === note.id;
                    const isEditing = editingNoteId === note.id;

                    return (
                      <motion.div
                        key={note.id}
                        initial={{ opacity: 0, y: prefersReduced ? 0 : 10 }}
                        animate={{ opacity: 1, y: 0 }}
                        layout={!prefersReduced}
                        transition={{ duration: 0.3, delay: Math.min(i, 8) * 0.045, ease: [0.23, 1, 0.32, 1], layout: { duration: 0.32, ease: [0.32, 0.72, 0, 1] } }}
                        className={`overflow-hidden rounded-2xl border bg-[#14161D]/90 transition-colors duration-300 ${isExpanded ? 'border-[#E11D2E]/40 shadow-[0_0_24px_rgba(225,29,46,0.12)]' : 'border-white/10 hover:border-white/20'}`}
                      >
                        <button
                          type="button"
                          onClick={() => {
                            if (isEditing) return;
                            setExpandedNoteId(isExpanded ? null : note.id);
                          }}
                          className="flex w-full items-center justify-between gap-3 px-4 py-3.5 text-left"
                        >
                          <div className="min-w-0">
                            <div className="truncate font-display text-sm font-semibold text-[#F3F4F6]">
                              {note.title}
                            </div>
                            <div className="mt-0.5 font-mono-tech text-[10px] text-[#9CA3B0]">
                              updated {note.updatedAt}
                            </div>
                          </div>
                          <motion.span
                            animate={{ rotate: isExpanded ? 180 : 0 }}
                            transition={prefersReduced ? { duration: 0.12 } : { type: 'spring', stiffness: 380, damping: 24 }}
                            className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full border ${isExpanded ? 'border-[#E11D2E]/50 bg-[#E11D2E]/15 text-[#FF4D58]' : 'border-white/12 text-[#9CA3B0]'}`}
                          >
                            <ChevronDown className="h-4 w-4" />
                          </motion.span>
                        </button>

                        <AnimatePresence initial={false}>
                        {isExpanded && (
                          <motion.div
                            key="note-body"
                            initial={prefersReduced ? { opacity: 0 } : { height: 0, opacity: 0 }}
                            animate={{ height: 'auto', opacity: 1 }}
                            exit={prefersReduced ? { opacity: 0 } : { height: 0, opacity: 0 }}
                            transition={{ duration: 0.34, ease: [0.32, 0.72, 0, 1] }}
                            className="overflow-hidden"
                          >
                          <div className="border-t border-white/[0.07] px-4 pb-4 pt-3">
                            {isEditing ? (
                              <form
                                onSubmit={(e) => handleSaveEditNote(e, note.id)}
                                className="space-y-3"
                              >
                                <input
                                  type="text"
                                  required
                                  value={editTitle}
                                  onChange={(e) => setEditTitle(e.target.value)}
                                  className="w-full rounded-xl border border-white/15 bg-[#050507] px-3 py-2 text-sm text-[#F3F4F6] focus:border-[#E11D2E]/60 focus:outline-none"
                                />
                                <RichTextEditor
                                  value={editContent}
                                  onChange={setEditContent}
                                  placeholder="Write your notes... use the toolbar for headings, bold, lists and more."
                                  minHeightClass="min-h-[220px]"
                                  ariaLabel="Edit note content"
                                />
                                <div className="flex justify-end gap-2">
                                  <button
                                    type="button"
                                    onClick={() => setEditingNoteId(null)}
                                    className="btn-tactile rounded-full border border-white/15 px-3.5 py-1.5 font-mono-tech text-[10px] text-[#9CA3B0]"
                                  >
                                    Cancel
                                  </button>
                                  <button
                                    type="submit"
                                    className="btn-tactile rounded-full bg-[#F3F4F6] px-3.5 py-1.5 font-mono-tech text-[10px] font-semibold text-[#050507]"
                                  >
                                    Save note
                                  </button>
                                </div>
                              </form>
                            ) : (
                              <div className="space-y-3">
                                <RichTextView content={note.content} />

                                {!isReadOnly && (
                                <div className="flex items-center justify-end gap-2 pt-1">
                                  <button
                                    type="button"
                                    onClick={() => startEditNote(note)}
                                    className="btn-tactile flex items-center gap-1 rounded-full border border-white/12 bg-[#0D0E12] px-3 py-1 font-mono-tech text-[10px] text-[#9CA3B0] hover:text-[#F3F4F6]"
                                  >
                                    <Edit3 className="h-3 w-3" />
                                    Edit
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => onDeleteNote(book.id, note.id)}
                                    aria-label={`Delete note ${note.title}`}
                                    className="btn-tactile flex items-center gap-1 rounded-full border border-white/12 bg-[#0D0E12] px-3 py-1 font-mono-tech text-[10px] text-[#9CA3B0] hover:border-[#E11D2E]/50 hover:text-[#FF4D58]"
                                  >
                                    <Trash2 className="h-3 w-3" />
                                    Delete
                                  </button>
                                </div>
                                )}
                              </div>
                            )}
                          </div>
                          </motion.div>
                        )}
                        </AnimatePresence>
                      </motion.div>
                    );
                  })}
                </div>
              )}
            </div>
          </motion.aside>
        </div>
      )}
    </AnimatePresence>
  );
}
