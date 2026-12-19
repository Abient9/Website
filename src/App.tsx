import { useEffect, useRef, useState, useCallback, lazy, Suspense, type ReactNode } from 'react';
import { AnimatePresence, motion, MotionConfig, useReducedMotion } from 'motion/react';
import { RotateCcw, X, Upload, RefreshCw } from 'lucide-react';
import { Navbar, TAB_ORDER, type VaultTabId } from '@/components/Navbar';
import { HeroVideoBanner } from '@/components/HeroVideoBanner';
import { OverviewSections } from '@/components/OverviewSections';
import { fetchUnreadChatCount } from '@/lib/chatApi';
import { AuthScreen, ChooseDisplayNameScreen } from '@/components/AuthScreen';

// Heavy sections load on demand so first paint ships far less JS.
const MyResearchSection = lazy(() =>
  import('@/components/MyResearchSection').then((m) => ({ default: m.MyResearchSection }))
);
const CommandsSection = lazy(() =>
  import('@/components/CommandsSection').then((m) => ({ default: m.CommandsSection }))
);
const ToolsSection = lazy(() =>
  import('@/components/ToolsSection').then((m) => ({ default: m.ToolsSection }))
);
const UsersSection = lazy(() =>
  import('@/components/UsersSection').then((m) => ({ default: m.UsersSection }))
);
const ChatSection = lazy(() =>
  import('@/components/ChatSection').then((m) => ({ default: m.ChatSection }))
);
const ProfilePage = lazy(() =>
  import('@/components/ProfilePage').then((m) => ({ default: m.ProfilePage }))
);
const ScoutChat = lazy(() =>
  import('@/components/ScoutChat').then((m) => ({ default: m.ScoutChat }))
);
const DownloadNotesButton = lazy(() =>
  import('@/components/DownloadNotesButton').then((m) => ({ default: m.DownloadNotesButton }))
);
import { AmbientBackground } from '@/components/AmbientBackground';
import { IntroOverlay } from '@/components/IntroOverlay';
import { EntryModal } from '@/components/EntryModal';
import { EntryDrawer } from '@/components/EntryDrawer';
import { PaletteButton } from '@/components/PaletteButton';
import { SoundButton } from '@/components/SoundButton';
import { EdgeNav } from '@/components/EdgeNav';
import { playClick, playHover, playSuccess, playWhoosh, unlockSfx } from '@/lib/sfx';
import { supabase } from '@/lib/supabase';
import {
  createBookInDb,
  createProfileForUser,
  createCommandInDb,
  createNoteInDb,
  deleteBookInDb,
  deleteCommandInDb,
  deleteNoteInDb,
  fetchAllUsersSummaries,
  fetchOwnProfile,
  fetchUserVault,
  importLocalVaultToSupabase,
  signOut,
  updateBookStatusInDb,
  updateCommandInDb,
  updateNoteInDb,
  type UserProfile,
  type UserSummary,
} from '@/lib/vaultApi';
import {
  COMMANDS_STORAGE_KEY,
  RESEARCH_STORAGE_KEY,
  type BookEntry,
  type BookNote,
  type BookStatus,
  type CommandEntry,
  type ResearchSection,
} from '@/data/vaultData';

type UndoPayload =
  | { type: 'book'; item: BookEntry; index: number }
  | { type: 'note'; bookId: string; item: BookNote; index: number }
  | { type: 'command'; item: CommandEntry; index: number };

function parseHash(): { tab: VaultTabId; userName: string | null; profile: boolean } {
  if (typeof window === 'undefined') return { tab: 'overview', userName: null, profile: false };
  const raw = window.location.hash.replace(/^#/, '');
  if (raw === 'profile') {
    return { tab: 'overview', userName: null, profile: true };
  }
  if (raw.startsWith('users/')) {
    const name = decodeURIComponent(raw.slice('users/'.length)).trim();
    return { tab: 'users', userName: name || null, profile: false };
  }
  const tab = TAB_ORDER.includes(raw as VaultTabId) ? (raw as VaultTabId) : 'overview';
  return { tab, userName: null, profile: false };
}

function hasLocalVaultData(): boolean {
  try {
    const r = localStorage.getItem(RESEARCH_STORAGE_KEY);
    const c = localStorage.getItem(COMMANDS_STORAGE_KEY);
    const hasBooks = r ? JSON.parse(r)?.length > 0 : false;
    const hasCmds = c ? JSON.parse(c)?.length > 0 : false;
    return hasBooks || hasCmds;
  } catch {
    return false;
  }
}

export default function App() {
  const prefersReduced = useReducedMotion();

  // Opening logo: once per browser session, ~2.4s, skippable.
  const [showIntro, setShowIntro] = useState<boolean>(() => {
    try {
      return !sessionStorage.getItem('cybervault-intro-seen');
    } catch {
      return true;
    }
  });
  const finishIntro = useCallback(() => {
    try {
      sessionStorage.setItem('cybervault-intro-seen', '1');
    } catch {
      // ignore storage errors
    }
    setShowIntro(false);
  }, []);

  // Auth state
  const [authChecking, setAuthChecking] = useState(true);
  const [profile, setProfile] = useState<UserProfile | null>(() => {
    // Cached profile from this tab: on refresh the site renders logged-in
    // immediately instead of flashing/landing on the login page while the
    // session is re-validated in the background.
    try {
      const raw = sessionStorage.getItem('cyber-vault-profile-cache');
      return raw ? (JSON.parse(raw) as UserProfile) : null;
    } catch {
      return null;
    }
  });

  useEffect(() => {
    try {
      if (profile) {
        sessionStorage.setItem('cyber-vault-profile-cache', JSON.stringify(profile));
      }
    } catch {
      // ignore storage errors
    }
  }, [profile]);
  const [needsDisplayNameUserId, setNeedsDisplayNameUserId] = useState<string | null>(null);

  // Navigation state
  const initialHash = parseHash();
  const [activeTab, setActiveTab] = useState<VaultTabId>(initialHash.tab);
  const [showProfile, setShowProfile] = useState(initialHash.profile);
  const showProfileRef = useRef(false);
  showProfileRef.current = showProfile;
  const [selectedUserName, setSelectedUserName] = useState<string | null>(initialHash.userName);
  const [direction, setDirection] = useState<number>(1);
  const activeTabRef = useRef<VaultTabId>(activeTab);
  activeTabRef.current = activeTab;

  // Group-chat unread badge: count + a glow pulse on the Chat tab icon
  // whenever a message arrives while the user is on another tab.
  const [unreadChatCount, setUnreadChatCount] = useState(0);
  const [chatGlowKey, setChatGlowKey] = useState(0);

  // Vault data state
  const [books, setBooks] = useState<BookEntry[]>([]);
  const [commands, setCommands] = useState<CommandEntry[]>([]);
  const [userCount, setUserCount] = useState<number>(0);
  const [userSummaries, setUserSummaries] = useState<UserSummary[]>([]);
  const [vaultLoading, setVaultLoading] = useState(false);
  const [vaultError, setVaultError] = useState<string | null>(null);

  // One-time import prompt
  const [showImportPrompt, setShowImportPrompt] = useState(false);
  const [importing, setImporting] = useState(false);

  // Drawers & Modals
  const [selectedBookId, setSelectedBookId] = useState<string | null>(null);
  const [readOnlyBook, setReadOnlyBook] = useState<BookEntry | null>(null);
  const [expandedNoteId, setExpandedNoteId] = useState<string | null>(null);
  const [addBookModal, setAddBookModal] = useState<{
    open: boolean;
    section: ResearchSection;
  }>({ open: false, section: 'cybersec' });

  // Toasts
  const [undoToast, setUndoToast] = useState<UndoPayload | null>(null);
  const [errorToast, setErrorToast] = useState<string | null>(null);
  const undoTimerRef = useRef<number | null>(null);
  const errorTimerRef = useRef<number | null>(null);

  const selectedBook = readOnlyBook ?? books.find((b) => b.id === selectedBookId) ?? null;

  const showErrorToast = (msg: string) => {
    if (errorTimerRef.current) window.clearTimeout(errorTimerRef.current);
    setErrorToast(msg);
    errorTimerRef.current = window.setTimeout(() => setErrorToast(null), 4000);
  };

  const loadVaultData = useCallback(async (userId: string) => {
    setVaultLoading(true);
    setVaultError(null);
    try {
      const [vault, allUsers] = await Promise.all([
        fetchUserVault(userId),
        fetchAllUsersSummaries(),
      ]);
      setBooks(vault.books);
      setCommands(vault.commands);
      setUserCount(allUsers.length);
      setUserSummaries(allUsers);

      const importedKey = `cybervault-imported-v1-${userId}`;
      if (!localStorage.getItem(importedKey) && hasLocalVaultData()) {
        setShowImportPrompt(true);
      }
    } catch {
      setVaultError("Couldn't load. Retry");
    } finally {
      setVaultLoading(false);
    }
  }, []);

  // Check Supabase session on mount
  useEffect(() => {
    let mounted = true;
    supabase.auth.getSession().then(async ({ data: { session } }) => {
      if (!mounted) return;
      if (session?.user) {
        // getSession() only reads local storage — a session for an account
        // that has since been deleted still looks "logged in" there, and
        // its profile is gone, which used to dump the user on the Choose
        // display name screen. Validate with the server first: a deleted
        // account gets signed out and lands on the normal login page.
        // NOTE: do not sign out just because getUser() hiccuped (token
        // refresh race on page reload used to throw users to login).
        // The profile fetch below is the real test; only a genuinely
        // missing profile + rejected user means a deleted account.
        const { data: userData, error: userError } = await supabase.auth.getUser();
        if (!mounted) return;
        const userRejected =
          !userData?.user && userError && [400, 401, 403].includes(userError.status ?? 0);

        let prof = await fetchOwnProfile(session.user.id);
        if (!prof) {
          // One retry: a transient fetch failure must not dump a logged-in
          // user onto the Choose display name screen.
          await new Promise((r) => setTimeout(r, 600));
          if (!mounted) return;
          prof = await fetchOwnProfile(session.user.id);
        }
        if (!prof) {
          // Profile row genuinely missing (trigger could not create it):
          // recreate it automatically from the sign-up name instead of
          // asking again. Only if that fails do we show the name screen.
          const meta = session.user.user_metadata ?? {};
          const emailName = session.user.email?.endsWith('@users.cybervault.app')
            ? session.user.email.split('@')[0]
            : '';
          const candidate = String(meta.display_name ?? meta.name ?? emailName ?? '').trim();
          if (candidate) {
            const created = await createProfileForUser(session.user.id, candidate);
            if (!('error' in created)) prof = created;
          }
        }
        if (mounted) {
          if (prof && prof.name) {
            setProfile(prof);
            loadVaultData(prof.id);
          } else if (userRejected) {
            // Deleted account with a stale local session.
            try { sessionStorage.removeItem('cyber-vault-profile-cache'); } catch { /* ignore */ }
            setProfile(null);
            await supabase.auth.signOut();
          } else if (!profile) {
            setNeedsDisplayNameUserId(session.user.id);
          }
        }
      }
      if (mounted) setAuthChecking(false);
    });

    const { data: sub } = supabase.auth.onAuthStateChange(async (event, session) => {
      // Only an explicit sign-out clears the UI. INITIAL_SESSION / token
      // refresh events with a momentarily-null session must not throw a
      // logged-in user back to the login page on refresh.
      if (event === 'SIGNED_OUT' && !session?.user) {
        try { sessionStorage.removeItem('cyber-vault-profile-cache'); } catch { /* ignore */ }
        setProfile(null);
        setNeedsDisplayNameUserId(null);
        setBooks([]);
        setCommands([]);
        setShowImportPrompt(false);
      }
    });

    return () => {
      mounted = false;
      sub.subscription.unsubscribe();
    };
  }, [loadVaultData]);

  // Group-chat unread tracking (initial count + live arrivals).
  useEffect(() => {
    if (!profile) {
      setUnreadChatCount(0);
      return;
    }
    let cancelled = false;
    fetchUnreadChatCount(profile.id)
      .then((count) => {
        if (!cancelled && activeTabRef.current !== 'chat') {
          setUnreadChatCount(count);
        }
      })
      .catch(() => {
        /* chat tables not migrated yet — badge stays hidden */
      });
    const channel = supabase
      .channel('cyber-vault-chat-unread')
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'chat_messages' },
        (payload) => {
          const row = payload.new as { user_id?: string };
          if (!row.user_id || row.user_id === profile.id) return;
          if (activeTabRef.current === 'chat' && !showProfileRef.current) return;
          setUnreadChatCount((c) => c + 1);
          setChatGlowKey((k) => k + 1);
        }
      )
      .subscribe();
    return () => {
      cancelled = true;
      void supabase.removeChannel(channel);
    };
  }, [profile]);

  useEffect(() => {
    if (activeTab === 'chat' && !showProfile) setUnreadChatCount(0);
  }, [activeTab, showProfile]);

  // Hash routing
  useEffect(() => {
    if (!window.location.hash) {
      window.history.replaceState(null, '', `#${activeTabRef.current}`);
    }

    const handleHashChange = () => {
      const { tab, userName, profile: isProfile } = parseHash();
      setShowProfile(isProfile);
      const prevIdx = TAB_ORDER.indexOf(activeTabRef.current);
      const nextIdx = TAB_ORDER.indexOf(tab);
      if (tab !== activeTabRef.current) {
        setDirection(nextIdx >= prevIdx ? 1 : -1);
        setActiveTab(tab);
        window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
      }
      setSelectedUserName(userName);
    };

    window.addEventListener('hashchange', handleHashChange);
    return () => window.removeEventListener('hashchange', handleHashChange);
  }, []);

  // UI sound effects: quiet hover ticks + click blips on interactive
  // elements. AudioContext only starts after a real user gesture.
  useEffect(() => {
    const interactive = 'button, a, [role="button"], input[type="submit"]';
    let lastTarget: Element | null = null;
    const onOver = (e: PointerEvent) => {
      if (e.pointerType !== 'mouse') return;
      const el = (e.target as Element).closest?.(interactive);
      if (el && el !== lastTarget && !(el as HTMLButtonElement).disabled) {
        lastTarget = el;
        playHover();
      } else if (!el) {
        lastTarget = null;
      }
    };
    const onClick = (e: MouseEvent) => {
      const el = (e.target as Element).closest?.(interactive);
      // Elements with their own signature sound skip the generic blip.
      if (el?.closest('[data-sfx="own"]')) return;
      if (el && !(el as HTMLButtonElement).disabled) playClick();
    };
    const unlock = () => unlockSfx();
    document.addEventListener('pointerdown', unlock, { passive: true });
    document.addEventListener('keydown', unlock);
    document.addEventListener('pointerover', onOver, { passive: true });
    document.addEventListener('click', onClick, { passive: true });
    return () => {
      document.removeEventListener('pointerover', onOver);
      document.removeEventListener('click', onClick);
      document.removeEventListener('pointerdown', unlock);
      document.removeEventListener('keydown', unlock);
    };
  }, []);

  useEffect(() => {
    return () => {
      if (undoTimerRef.current) window.clearTimeout(undoTimerRef.current);
      if (errorTimerRef.current) window.clearTimeout(errorTimerRef.current);
    };
  }, []);

  const showUndoToast = (payload: UndoPayload) => {
    if (undoTimerRef.current) window.clearTimeout(undoTimerRef.current);
    setUndoToast(payload);
    undoTimerRef.current = window.setTimeout(() => setUndoToast(null), 4500);
  };

  const handleSelectTab = (tab: VaultTabId) => {
    setShowProfile(false);
    if (tab === activeTab && !selectedUserName) return;
    playWhoosh();
    const prevIdx = TAB_ORDER.indexOf(activeTab);
    const nextIdx = TAB_ORDER.indexOf(tab);
    setDirection(nextIdx >= prevIdx ? 1 : -1);
    setActiveTab(tab);
    setSelectedUserName(null);
    window.history.pushState(null, '', `#${tab}`);
    window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
  };

  const handleOpenProfile = () => {
    setShowProfile(true);
    setSelectedUserName(null);
    window.history.pushState(null, '', '#profile');
    window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
  };

  const handleSelectUser = (name: string) => {
    setActiveTab('users');
    setSelectedUserName(name);
    window.history.pushState(null, '', `#users/${encodeURIComponent(name)}`);
    window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
  };

  const handleBackToUsers = () => {
    setSelectedUserName(null);
    window.history.pushState(null, '', '#users');
    window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
  };

  const handleAuthenticated = async (prof: UserProfile) => {
    // AuthScreen may return a profile without the owner-only fields;
    // refresh from the owner view so the navbar/profile show them.
    const own = await fetchOwnProfile(prof.id);
    const finalProfile = own ?? prof;
    if (!finalProfile.name) {
      setNeedsDisplayNameUserId(finalProfile.id);
      return;
    }
    playSuccess();
    setProfile(finalProfile);
    loadVaultData(finalProfile.id);
  };

  const handleDisplayNameChosen = (prof: UserProfile) => {
    setNeedsDisplayNameUserId(null);
    setProfile(prof);
    loadVaultData(prof.id);
  };

  const handleLogout = async () => {
    try { sessionStorage.removeItem('cyber-vault-profile-cache'); } catch { /* ignore */ }
    await signOut();
    setProfile(null);
    setNeedsDisplayNameUserId(null);
    setShowProfile(false);
  };

  const handleImportLocal = async () => {
    if (!profile) return;
    setImporting(true);
    try {
      await importLocalVaultToSupabase(profile.id);
      localStorage.setItem(`cybervault-imported-v1-${profile.id}`, 'true');
      setShowImportPrompt(false);
      await loadVaultData(profile.id);
    } catch {
      showErrorToast('Failed to import local data. Please try again.');
    } finally {
      setImporting(false);
    }
  };

  const handleDismissImport = () => {
    if (profile) {
      localStorage.setItem(`cybervault-imported-v1-${profile.id}`, 'dismissed');
    }
    setShowImportPrompt(false);
  };

  const handleOpenBook = (book: BookEntry, noteId: string | null = null) => {
    // Always land on My Research first, even when opened from the
    // Overview tree / recent activity.
    handleSelectTab('my-research');
    setReadOnlyBook(null);
    setSelectedBookId(book.id);
    setExpandedNoteId(noteId);
  };

  // Book CRUD (Optimistic + Rollback)
  const handleSaveBook = async (newBook: BookEntry) => {
    if (!profile) return;
    const id = crypto.randomUUID();
    const bookWithId: BookEntry = { ...newBook, id };
    setBooks((prev) => [bookWithId, ...prev]);
    try {
      await createBookInDb(profile.id, {
        id,
        section: bookWithId.section,
        title: bookWithId.title,
        status: bookWithId.status,
      });
    } catch {
      setBooks((prev) => prev.filter((b) => b.id !== id));
      showErrorToast('Could not save book. Changes reverted.');
    }
  };

  const handleBookStatusChange = async (bookId: string, status: BookStatus) => {
    const prevBooks = books;
    const now = new Date().toISOString();
    setBooks((prev) =>
      prev.map((b) => (b.id === bookId ? { ...b, status, updatedAt: now } : b))
    );
    try {
      await updateBookStatusInDb(bookId, status);
    } catch {
      setBooks(prevBooks);
      showErrorToast('Could not update book status.');
    }
  };

  const handleDeleteBook = async (id: string) => {
    const idx = books.findIndex((b) => b.id === id);
    if (idx === -1) return;
    const target = books[idx];
    setBooks((prev) => prev.filter((b) => b.id !== id));
    if (selectedBookId === id) setSelectedBookId(null);
    showUndoToast({ type: 'book', item: target, index: idx });
    try {
      await deleteBookInDb(id);
    } catch {
      setBooks((prev) => {
        const copy = [...prev];
        copy.splice(idx, 0, target);
        return copy;
      });
      showErrorToast('Could not delete book.');
    }
  };

  // Note CRUD
  const handleAddBookNote = async (
    bookId: string,
    noteInput: Omit<BookNote, 'id' | 'createdAt' | 'updatedAt'>
  ) => {
    if (!profile) return;
    const now = new Date().toISOString();
    const note: BookNote = {
      id: crypto.randomUUID(),
      ...noteInput,
      createdAt: now,
      updatedAt: now,
    };
    const prevBooks = books;
    setBooks((prev) =>
      prev.map((b) =>
        b.id === bookId ? { ...b, notes: [note, ...b.notes], updatedAt: now } : b
      )
    );
    try {
      await createNoteInDb(profile.id, bookId, {
        id: note.id,
        title: note.title,
        content: note.content,
        code: note.code,
      });
    } catch {
      setBooks(prevBooks);
      showErrorToast('Could not save note.');
    }
  };

  const handleUpdateBookNote = async (
    bookId: string,
    noteId: string,
    patch: { title: string; content: string; code?: string }
  ) => {
    const prevBooks = books;
    const now = new Date().toISOString();
    setBooks((prev) =>
      prev.map((b) =>
        b.id === bookId
          ? {
              ...b,
              updatedAt: now,
              notes: b.notes.map((n) =>
                n.id === noteId ? { ...n, ...patch, updatedAt: now } : n
              ),
            }
          : b
      )
    );
    try {
      await updateNoteInDb(noteId, patch);
    } catch {
      setBooks(prevBooks);
      showErrorToast('Could not save note changes.');
    }
  };

  const handleDeleteBookNote = async (bookId: string, noteId: string) => {
    const book = books.find((b) => b.id === bookId);
    if (!book) return;
    const idx = book.notes.findIndex((n) => n.id === noteId);
    if (idx === -1) return;
    const target = book.notes[idx];
    const now = new Date().toISOString();
    setBooks((prev) =>
      prev.map((b) =>
        b.id === bookId
          ? { ...b, updatedAt: now, notes: b.notes.filter((n) => n.id !== noteId) }
          : b
      )
    );
    showUndoToast({ type: 'note', bookId, item: target, index: idx });
    try {
      await deleteNoteInDb(noteId);
    } catch {
      setBooks((prev) =>
        prev.map((b) => {
          if (b.id !== bookId) return b;
          const notes = [...b.notes];
          notes.splice(idx, 0, target);
          return { ...b, notes };
        })
      );
      showErrorToast('Could not delete note.');
    }
  };

  // Command CRUD
  const handleAddCommand = async (newCmd: CommandEntry) => {
    if (!profile) return;
    const id = crypto.randomUUID();
    const cmdWithId: CommandEntry = { ...newCmd, id };
    setCommands((prev) => [cmdWithId, ...prev]);
    try {
      await createCommandInDb(profile.id, {
        id,
        os: cmdWithId.os,
        command: cmdWithId.command,
        notes: cmdWithId.notes,
      });
    } catch {
      setCommands((prev) => prev.filter((c) => c.id !== id));
      showErrorToast('Could not save command.');
    }
  };

  const handleUpdateCommand = async (updated: CommandEntry) => {
    const prevCommands = commands;
    setCommands((prev) => prev.map((c) => (c.id === updated.id ? updated : c)));
    try {
      await updateCommandInDb(updated.id, {
        command: updated.command,
        notes: updated.notes,
      });
    } catch {
      setCommands(prevCommands);
      showErrorToast('Could not save command note.');
    }
  };

  const handleDeleteCommand = async (id: string) => {
    const idx = commands.findIndex((c) => c.id === id);
    if (idx === -1) return;
    const target = commands[idx];
    setCommands((prev) => prev.filter((c) => c.id !== id));
    showUndoToast({ type: 'command', item: target, index: idx });
    try {
      await deleteCommandInDb(id);
    } catch {
      setCommands((prev) => {
        const copy = [...prev];
        copy.splice(idx, 0, target);
        return copy;
      });
      showErrorToast('Could not delete command.');
    }
  };

  const handleUndoDelete = async () => {
    if (!undoToast || !profile) return;
    if (undoToast.type === 'book') {
      const { item, index } = undoToast;
      setBooks((prev) => {
        const next = [...prev];
        next.splice(Math.min(index, next.length), 0, item);
        return next;
      });
      createBookInDb(profile.id, item).catch(() => {});
    } else if (undoToast.type === 'note') {
      const { bookId, item, index } = undoToast;
      setBooks((prev) =>
        prev.map((b) => {
          if (b.id !== bookId) return b;
          const nextNotes = [...b.notes];
          nextNotes.splice(Math.min(index, nextNotes.length), 0, item);
          return { ...b, notes: nextNotes };
        })
      );
      createNoteInDb(profile.id, bookId, item).catch(() => {});
    } else {
      const { item, index } = undoToast;
      setCommands((prev) => {
        const next = [...prev];
        next.splice(Math.min(index, next.length), 0, item);
        return next;
      });
      createCommandInDb(profile.id, item).catch(() => {});
    }
    setUndoToast(null);
  };

  const tabVariants = {
    enter: (dir: number) =>
      prefersReduced
        ? { opacity: 0 }
        : { opacity: 0, x: dir > 0 ? 34 : -34, scale: 0.992 },
    center: { opacity: 1, x: 0, scale: 1 },
    exit: (dir: number) =>
      prefersReduced
        ? { opacity: 0 }
        : { opacity: 0, x: dir > 0 ? -34 : 34, scale: 0.992 },
  };

  let content: ReactNode;

  if (authChecking) {
    content = (
      <div className="min-h-screen flex items-center justify-center">
        {showIntro && <IntroOverlay onDone={finishIntro} />}
        <div className="h-8 w-8 animate-spin rounded-full border-2 border-accent border-t-transparent" />
      </div>
    );
  } else if (!profile) {
    if (needsDisplayNameUserId) {
      content = (
        <ChooseDisplayNameScreen
          userId={needsDisplayNameUserId}
          onDone={handleDisplayNameChosen}
          onLogout={() => void handleLogout()}
        />
      );
    } else {
      content = (
        <>
          {showIntro && <IntroOverlay onDone={finishIntro} />}
          <AmbientBackground />
          <AuthScreen onAuthenticated={handleAuthenticated} />
        </>
      );
    }
  } else {
    const totalNotes = books.reduce((sum, b) => sum + b.notes.length, 0);
    content = (
    <MotionConfig reducedMotion="user">
      <div className="min-h-screen text-ink selection:bg-accent/35 selection:text-void">
        {showIntro && <IntroOverlay onDone={finishIntro} />}
        <Navbar
          activeTab={activeTab}
          onSelectTab={handleSelectTab}
          unreadChatCount={unreadChatCount}
          chatGlowKey={chatGlowKey}
          profile={profile}
          onOpenProfile={handleOpenProfile}
          onLogout={handleLogout}
        />

        <AmbientBackground />

        {/* One-time localStorage import banner */}
        {showImportPrompt && (
          <div className="fixed top-20 left-1/2 z-50 w-[92%] max-w-xl -translate-x-1/2 rounded-2xl border border-accent/40 bg-void/95 p-4 shadow-2xl">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex items-center gap-3">
                <Upload className="h-4 w-4 shrink-0 text-accent" />
                <p className="text-xs sm:text-sm text-ink">
                  Import your saved research into your account?
                </p>
              </div>
              <div className="flex items-center gap-2 self-end sm:self-auto">
                <button
                  type="button"
                  onClick={handleDismissImport}
                  disabled={importing}
                  className="rounded-full border border-accent/15 px-3 py-1.5 text-xs text-muted hover:text-ink"
                >
                  Not now
                </button>
                <button
                  type="button"
                  onClick={handleImportLocal}
                  disabled={importing}
                  className="rounded-full bg-accent px-4 py-1.5 text-xs font-semibold text-void hover:bg-accent disabled:opacity-50"
                >
                  {importing ? 'Importing...' : 'Import'}
                </button>
              </div>
            </div>
          </div>
        )}

        <main
          id="main-content"
          className="relative overflow-x-clip"
        >
          <Suspense
            fallback={
              <div className="flex min-h-[50vh] items-center justify-center">
                <div className="h-8 w-8 animate-spin rounded-full border-2 border-accent border-t-transparent" />
              </div>
            }
          >
          {showProfile ? (
            <ProfilePage
              profile={profile}
              counts={{
                books: books.length,
                notes: totalNotes,
                commands: commands.length,
              }}
              onProfileUpdated={setProfile}
              onLogout={handleLogout}
            />
          ) : vaultError ? (
            <div className="mx-auto max-w-xl px-6 pt-36 text-center">
              <div className="rounded-3xl border border-accent/30 bg-void p-10">
                <p className="text-sm text-accent">{vaultError}</p>
                <button
                  type="button"
                  onClick={() => loadVaultData(profile.id)}
                  className="btn-tactile mt-4 inline-flex items-center gap-2 rounded-full border border-accent/15 bg-panel px-4 py-2 font-mono-tech text-xs text-ink"
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                  Retry
                </button>
              </div>
            </div>
          ) : (
            <AnimatePresence mode="wait" custom={direction} initial={false}>
              {activeTab === 'overview' && (
                <motion.div
                  key="tab-overview"
                  custom={direction}
                  variants={tabVariants}
                  initial="enter"
                  animate="center"
                  exit="exit"
                  transition={{ duration: 0.21, ease: [0.16, 1, 0.3, 1] }}
                  className="transform-gpu"
                >
                  <HeroVideoBanner onOpenTab={handleSelectTab} />
                  <OverviewSections
                    books={books}
                    commands={commands}
                    userCount={userCount}
                    users={userSummaries}
                    onOpenTab={handleSelectTab}
                    onOpenBook={handleOpenBook}
                    onSelectUser={handleSelectUser}
                  />
                </motion.div>
              )}

              {activeTab === 'my-research' && (
                <motion.div
                  key="tab-my-research"
                  custom={direction}
                  variants={tabVariants}
                  initial="enter"
                  animate="center"
                  exit="exit"
                  transition={{ duration: 0.21, ease: [0.16, 1, 0.3, 1] }}
                  className="transform-gpu"
                >
                  {vaultLoading ? (
                    <div className="mx-auto max-w-6xl px-6 pt-28 space-y-4">
                      <div className="skeleton-shimmer h-40 rounded-3xl border border-accent/10" />
                    </div>
                  ) : (
                    <MyResearchSection
                      books={books}
                      onSelectBook={(b) => handleOpenBook(b, null)}
                      onOpenAddBook={(section) => setAddBookModal({ open: true, section })}
                      onDeleteBook={handleDeleteBook}
                    />
                  )}
                </motion.div>
              )}

              {activeTab === 'commands' && (
                <motion.div
                  key="tab-commands"
                  custom={direction}
                  variants={tabVariants}
                  initial="enter"
                  animate="center"
                  exit="exit"
                  transition={{ duration: 0.21, ease: [0.16, 1, 0.3, 1] }}
                  className="transform-gpu"
                >
                  <CommandsSection
                    commands={commands}
                    onAddCommand={handleAddCommand}
                    onUpdateCommand={handleUpdateCommand}
                    onDeleteCommand={handleDeleteCommand}
                  />
                </motion.div>
              )}

              {activeTab === 'tools' && (
                <motion.div
                  key="tab-tools"
                  custom={direction}
                  variants={tabVariants}
                  initial="enter"
                  animate="center"
                  exit="exit"
                  transition={{ duration: 0.21, ease: [0.16, 1, 0.3, 1] }}
                  className="transform-gpu"
                >
                  <ToolsSection />
                </motion.div>
              )}

              {activeTab === 'users' && (
                <motion.div
                  key="tab-users"
                  custom={direction}
                  variants={tabVariants}
                  initial="enter"
                  animate="center"
                  exit="exit"
                  transition={{ duration: 0.21, ease: [0.16, 1, 0.3, 1] }}
                  className="transform-gpu"
                >
                  <UsersSection
                    currentUserId={profile.id}
                    isAdmin={profile.role === 'admin'}
                    selectedUserName={selectedUserName}
                    onSelectUser={handleSelectUser}
                    onBackToUsers={handleBackToUsers}
                    onNavigateToMyResearch={() => handleSelectTab('my-research')}
                    onSelectReadOnlyBook={(b) => {
                      setSelectedBookId(null);
                      setExpandedNoteId(null);
                      setReadOnlyBook(b);
                    }}
                  />
                </motion.div>
              )}
              {activeTab === 'chat' && (
                <motion.div
                  key="tab-chat"
                  custom={direction}
                  variants={tabVariants}
                  initial="enter"
                  animate="center"
                  exit="exit"
                  transition={{ duration: 0.21, ease: [0.16, 1, 0.3, 1] }}
                  className="transform-gpu"
                >
                  <ChatSection
                    currentUserId={profile.id}
                    isAdmin={profile.role === 'admin'}
                    onRead={() => setUnreadChatCount(0)}
                  />
                </motion.div>
              )}
            </AnimatePresence>
          )}
          </Suspense>
        </main>

        <EntryDrawer
          book={selectedBook}
          initialExpandedNoteId={expandedNoteId}
          isReadOnly={Boolean(readOnlyBook)}
          onClose={() => {
            setSelectedBookId(null);
            setReadOnlyBook(null);
            setExpandedNoteId(null);
          }}
          onStatusChange={handleBookStatusChange}
          onAddNote={handleAddBookNote}
          onUpdateNote={handleUpdateBookNote}
          onDeleteNote={handleDeleteBookNote}
        />

        <EntryModal
          open={addBookModal.open}
          section={addBookModal.section}
          onClose={() => setAddBookModal((prev) => ({ ...prev, open: false }))}
          onSave={handleSaveBook}
        />

        {(activeTab === 'my-research' || activeTab === 'commands') && !showProfile && (
          <Suspense fallback={null}>
            <DownloadNotesButton tab={activeTab} books={books} commands={commands} />
          </Suspense>
        )}

        {!showProfile && (
          <EdgeNav activeTab={activeTab} onSelectTab={handleSelectTab} />
        )}

        <Suspense fallback={null}>
          <ScoutChat currentTab={showProfile ? 'profile' : activeTab} />
        </Suspense>

        {/* Error Toast */}
        <AnimatePresence>
          {errorToast && (
            <motion.div
              role="alert"
              initial={{ opacity: 0, y: 16 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 12 }}
              className="fixed bottom-5 left-5 z-[60] rounded-full border border-accent/40 bg-void/95 px-4 py-2.5 text-xs text-accent shadow-2xl"
            >
              {errorToast}
            </motion.div>
          )}
        </AnimatePresence>

        {/* Undo Delete Toast */}
        <AnimatePresence>
          {undoToast && (
            <motion.div
              role="status"
              aria-live="polite"
              initial={{ opacity: 0, y: 16, scale: 0.96 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 12, scale: 0.96 }}
              transition={{ duration: 0.22, ease: [0.23, 1, 0.32, 1] }}
              className="fixed bottom-5 right-5 z-[60] flex items-center gap-3 rounded-full border border-accent/15 bg-void/95 py-2.5 pl-4 pr-3 shadow-2xl"
            >
              <span className="max-w-[220px] truncate text-xs text-ink">
                Deleted <span className="font-medium">&ldquo;{undoToast.item.title}&rdquo;</span>
              </span>
              <button
                type="button"
                onClick={handleUndoDelete}
                className="btn-tactile flex items-center gap-1.5 rounded-full bg-accent px-3 py-1 font-mono-tech text-[11px] font-semibold text-void hover:bg-accent"
              >
                <RotateCcw className="h-3 w-3" />
                UNDO
              </button>
              <button
                type="button"
                aria-label="Dismiss notification"
                onClick={() => setUndoToast(null)}
                className="rounded-full p-1 text-muted hover:text-ink"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </MotionConfig>
    );
  }

  return (
    <>
      {content}
      <SoundButton />
      <PaletteButton />
    </>
  );
}
