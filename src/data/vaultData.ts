export type ResearchSection = 'cybersec' | 'ethical-hacking' | 'courses';
/** Legacy 'In Progress' rows (old courses) display as 'Reading'. */
export type BookStatus = 'Reading' | 'In Progress' | 'Queued' | 'Completed';

export interface BookNote {
  id: string;
  title: string;
  content: string;
  code?: string;
  createdAt: string;
  updatedAt: string;
}

export interface BookEntry {
  id: string;
  section: ResearchSection;
  title: string;
  author?: string;
  status: BookStatus;
  notes: BookNote[];
  createdAt: string;
  updatedAt: string;
}

export type CommandOS = 'windows' | 'linux';

export interface CommandEntry {
  id: string;
  os: CommandOS;
  title: string;
  category: string;
  command: string;
  notes: string;
  updatedAt: string;
}

export const RESEARCH_STORAGE_KEY = 'cybervault-research-v2';
export const RESEARCH_BACKUP_KEY = 'cybervault-research-v2-backup';
export const COMMANDS_STORAGE_KEY = 'cybervault-commands-v2';

export const INITIAL_BOOKS: BookEntry[] = [];
export const INITIAL_COMMANDS: CommandEntry[] = [];

interface LegacyResearchEntry {
  id?: string;
  kind?: 'note' | 'book';
  section?: ResearchSection;
  title?: string;
  author?: string;
  subtitleOrAuthor?: string;
  content?: string;
  snippet?: string;
  code?: string;
  bookStatus?: BookStatus;
  status?: BookStatus;
  updatedAt?: string;
  createdAt?: string;
  notes?: BookNote[];
}

function normalizeDate(value?: string): string {
  if (typeof value === 'string' && value.trim().length > 0) return value.trim();
  return new Date().toISOString().slice(0, 10);
}

function normalizeSection(value?: string): ResearchSection {
  if (value === 'ethical-hacking' || value === 'courses') return value;
  return 'cybersec';
}

function normalizeStatus(value?: string): BookStatus {
  if (
    value === 'Queued' ||
    value === 'Completed' ||
    value === 'Reading' ||
    value === 'In Progress'
  )
    return value;
  return 'Reading';
}

/**
 * Loads books from `cybervault-research-v2`.
 * If old-shape data (standalone notes / legacy books without `notes` array) is found:
 * 1) Backs up the raw string once to `cybervault-research-v2-backup`.
 * 2) Converts legacy books (turning any legacy `content` into a `"Book notes"` note).
 * 3) Moves legacy standalone notes into an auto-created `"General Notes"` book per section.
 * 4) Saves the converted array back to `cybervault-research-v2`.
 */
export function loadAndMigrateResearchBooks(): BookEntry[] {
  if (typeof window === 'undefined') return INITIAL_BOOKS;

  try {
    const raw = localStorage.getItem(RESEARCH_STORAGE_KEY);
    if (!raw) return INITIAL_BOOKS;

    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return INITIAL_BOOKS;
    if (parsed.length === 0) return INITIAL_BOOKS;

    const needsMigration = parsed.some(
      (item: LegacyResearchEntry) =>
        item &&
        (item.kind === 'note' ||
          item.kind === 'book' ||
          !Array.isArray(item.notes))
    );

    if (!needsMigration) {
      return (parsed as LegacyResearchEntry[]).map((b, idx) => ({
        id: b.id || `book-${Date.now()}-${idx}`,
        section: normalizeSection(b.section),
        title: (b.title || 'Untitled Book').trim(),
        author: b.author?.trim() || undefined,
        status: normalizeStatus(b.status),
        notes: Array.isArray(b.notes)
          ? b.notes.map((n, nIdx) => ({
              id: n.id || `note-${Date.now()}-${idx}-${nIdx}`,
              title: (n.title || 'Untitled Note').trim(),
              content: n.content || '',
              code: n.code?.trim() ? n.code : undefined,
              createdAt: normalizeDate(n.createdAt || n.updatedAt),
              updatedAt: normalizeDate(n.updatedAt || n.createdAt),
            }))
          : [],
        createdAt: normalizeDate(b.createdAt || b.updatedAt),
        updatedAt: normalizeDate(b.updatedAt || b.createdAt),
      }));
    }

    // Back up original raw value once before migrating
    if (!localStorage.getItem(RESEARCH_BACKUP_KEY)) {
      localStorage.setItem(RESEARCH_BACKUP_KEY, raw);
    }

    const migratedBooks: BookEntry[] = [];
    const generalNotesBySection: Record<ResearchSection, BookNote[]> = {
      cybersec: [],
      'ethical-hacking': [],
      courses: [],
    };

    (parsed as LegacyResearchEntry[]).forEach((item, idx) => {
      if (!item || typeof item !== 'object') return;
      const section = normalizeSection(item.section);
      const dateStr = normalizeDate(item.updatedAt || item.createdAt);

      if (item.kind === 'book') {
        const notes: BookNote[] = [];
        const legacyContent = item.content?.trim();
        if (
          legacyContent &&
          legacyContent !== 'Book added to Cyber Vault reading list.'
        ) {
          notes.push({
            id: `note-migrated-${Date.now()}-${idx}`,
            title: 'Book notes',
            content: legacyContent,
            code: item.snippet?.trim() || item.code?.trim() || undefined,
            createdAt: dateStr,
            updatedAt: dateStr,
          });
        }

        migratedBooks.push({
          id: item.id || `book-${Date.now()}-${idx}`,
          section,
          title: (item.title || 'Untitled Book').trim(),
          author:
            item.subtitleOrAuthor && item.subtitleOrAuthor !== 'Personal Library'
              ? item.subtitleOrAuthor.trim()
              : item.author?.trim() || undefined,
          status: normalizeStatus(item.bookStatus || item.status),
          notes,
          createdAt: normalizeDate(item.createdAt || dateStr),
          updatedAt: dateStr,
        });
      } else {
        // Standalone note -> place into "General Notes" book for its section
        generalNotesBySection[section].push({
          id: item.id || `note-${Date.now()}-${idx}`,
          title: (item.title || 'Untitled Note').trim(),
          content: item.content || '',
          code: item.snippet?.trim() || item.code?.trim() || undefined,
          createdAt: normalizeDate(item.createdAt || dateStr),
          updatedAt: dateStr,
        });
      }
    });

    (['cybersec', 'ethical-hacking'] as const).forEach((sec) => {
      const secNotes = generalNotesBySection[sec];
      if (secNotes.length > 0) {
        const latestDate = secNotes
          .map((n) => n.updatedAt)
          .sort()
          .reverse()[0];
        migratedBooks.push({
          id: `general-notes-${sec}`,
          section: sec,
          title: 'General Notes',
          status: 'Reading',
          notes: secNotes,
          createdAt: latestDate,
          updatedAt: latestDate,
        });
      }
    });

    localStorage.setItem(RESEARCH_STORAGE_KEY, JSON.stringify(migratedBooks));
    return migratedBooks;
  } catch {
    return INITIAL_BOOKS;
  }
}
