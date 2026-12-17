import { useEffect, useState, useMemo } from 'react';
import {
  Users,
  Search,
  ArrowLeft,
  BookOpen,
  FileText,
  Terminal,
  RefreshCw,
  Eye,
  Globe,
  Lock,
  ShieldCheck,
  ShieldOff,
  Trash2,
} from 'lucide-react';
import { motion } from 'motion/react';
import type { BookEntry, CommandEntry } from '@/data/vaultData';
import {
  adminDeleteUser,
  adminSetUserRole,
  fetchAllUsersSummaries,
  fetchUserProfileByName,
  fetchUserVault,
  type UserProfile,
  type UserSummary,
} from '@/lib/vaultApi';
import { MyResearchSection } from './MyResearchSection';
import { CommandsSection } from './CommandsSection';
import { UserAvatar } from './ProfilePage';
import { ConfirmDeleteModal } from './ConfirmDeleteModal';
import { AdminBadge } from './Navbar';

function ProfileLinksRow({ profile }: { profile: UserProfile }) {
  const links = profile.links ?? {};
  const entries: { label: string; url: string; Icon: typeof Globe }[] = [];
  if (links.github) entries.push({ label: 'GitHub', url: links.github, Icon: Globe });
  if (links.tryhackme) entries.push({ label: 'TryHackMe', url: links.tryhackme, Icon: Globe });
  if (links.hackthebox) entries.push({ label: 'Hack The Box', url: links.hackthebox, Icon: Globe });
  if (links.website) entries.push({ label: 'Website', url: links.website, Icon: Globe });
  if (entries.length === 0) return null;
  return (
    <div className="mt-3 flex items-center gap-2">
      {entries.map(({ label, url, Icon }) => (
        <a
          key={label}
          href={url}
          target="_blank"
          rel="noreferrer"
          title={label}
          aria-label={label}
          onClick={(e) => e.stopPropagation()}
          className="flex h-7 w-7 items-center justify-center rounded-full border border-[#50E8F4]/10 bg-white/[0.04] text-[#8FB8C4] transition-colors hover:border-[#50E8F4]/40 hover:text-[#C7F8FE]"
        >
          <Icon className="h-3.5 w-3.5" />
        </a>
      ))}
    </div>
  );
}

interface UsersSectionProps {
  currentUserId: string;
  /** Admins see private research and the Delete user control. */
  isAdmin?: boolean;
  selectedUserName: string | null;
  onSelectUser: (name: string) => void;
  onBackToUsers: () => void;
  onNavigateToMyResearch: () => void;
  onSelectReadOnlyBook: (book: BookEntry) => void;
}

export function UsersSection({
  currentUserId,
  isAdmin = false,
  selectedUserName,
  onSelectUser,
  onBackToUsers,
  onNavigateToMyResearch,
  onSelectReadOnlyBook,
}: UsersSectionProps) {
  const [users, setUsers] = useState<UserSummary[]>([]);
  const [loadingList, setLoadingList] = useState(true);
  const [listError, setListError] = useState<string | null>(null);
  const [search, setSearch] = useState('');

  const [viewedProfile, setViewedProfile] = useState<UserProfile | null>(null);
  const [viewedBooks, setViewedBooks] = useState<BookEntry[]>([]);
  const [viewedCommands, setViewedCommands] = useState<CommandEntry[]>([]);
  const [loadingUser, setLoadingUser] = useState(false);
  const [userError, setUserError] = useState<string | null>(null);

  // Admin-only delete-user flow (confirmation modal first, always).
  const [deleteTarget, setDeleteTarget] = useState<{ id: string; name: string } | null>(null);
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  // Admin-only make/remove admin.
  const [roleBusyId, setRoleBusyId] = useState<string | null>(null);
  const [roleError, setRoleError] = useState<string | null>(null);

  const toggleAdminRole = async (id: string, currentRole: string | undefined) => {
    if (roleBusyId) return;
    const nextRole = currentRole === 'admin' ? 'user' : 'admin';
    setRoleBusyId(id);
    setRoleError(null);
    const res = await adminSetUserRole(id, nextRole);
    setRoleBusyId(null);
    if ('error' in res) {
      setRoleError(res.error);
      return;
    }
    setUsers((prev) =>
      prev.map((u) => (u.id === id ? { ...u, role: nextRole } : u))
    );
    setViewedProfile((prev) =>
      prev && prev.id === id ? { ...prev, role: nextRole } : prev
    );
  };

  const askDeleteUser = (id: string, name: string) => {
    setDeleteError(null);
    setDeleteTarget({ id, name });
  };

  const confirmDeleteUser = async () => {
    if (!deleteTarget || deleteBusy) return;
    setDeleteBusy(true);
    setDeleteError(null);
    const res = await adminDeleteUser(deleteTarget.id);
    setDeleteBusy(false);
    if ('error' in res) {
      setDeleteError(res.error);
      return;
    }
    setUsers((prev) => prev.filter((u) => u.id !== deleteTarget.id));
    const wasViewing = viewedProfile?.id === deleteTarget.id;
    setDeleteTarget(null);
    if (wasViewing) onBackToUsers();
  };

  const deleteUserModal = (
    <>
    {roleError && (
      <div
        role="alert"
        className="fixed bottom-6 left-1/2 z-[85] -translate-x-1/2 rounded-full border border-[#50E8F4]/40 bg-[#001619] px-4 py-2.5 text-sm text-[#C7F8FE] shadow-2xl"
      >
        {roleError}
      </div>
    )}
    <ConfirmDeleteModal
      open={deleteTarget !== null}
      title="Delete this user?"
      message={
        deleteTarget
          ? `Delete ${deleteTarget.name}'s account, profile, books, notes and commands? This cannot be undone.`
          : ''
      }
      confirmLabel="Delete user"
      busy={deleteBusy}
      error={deleteError}
      onCancel={() => {
        if (!deleteBusy) setDeleteTarget(null);
      }}
      onConfirm={() => void confirmDeleteUser()}
    />
    </>
  );

  const loadUsers = async () => {
    setLoadingList(true);
    setListError(null);
    try {
      const data = await fetchAllUsersSummaries();
      setUsers(data);
    } catch {
      setListError("Couldn't load. Retry");
    } finally {
      setLoadingList(false);
    }
  };

  useEffect(() => {
    if (!selectedUserName) {
      loadUsers();
    }
  }, [selectedUserName]);

  const loadViewedUser = async (name: string) => {
    setLoadingUser(true);
    setUserError(null);
    try {
      const profile = await fetchUserProfileByName(name);
      if (!profile) {
        setUserError('User not found.');
        setLoadingUser(false);
        return;
      }
      setViewedProfile(profile);
      // Private profiles: name/avatar/bio stay visible, research does not.
      // RLS also blocks the vault queries below, so this is defence in depth.
      if (profile.isPublic === false && profile.id !== currentUserId && !isAdmin) {
        setViewedBooks([]);
        setViewedCommands([]);
        return;
      }
      const vault = await fetchUserVault(profile.id);
      setViewedBooks(vault.books);
      setViewedCommands(vault.commands);
    } catch {
      setUserError("Couldn't load. Retry");
    } finally {
      setLoadingUser(false);
    }
  };

  useEffect(() => {
    if (selectedUserName) {
      loadViewedUser(selectedUserName);
    } else {
      setViewedProfile(null);
      setViewedBooks([]);
      setViewedCommands([]);
    }
  }, [selectedUserName]);

  const filteredUsers = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return users;
    return users.filter((u) => u.name.toLowerCase().includes(q));
  }, [users, search]);

  // Read-only detail view for a selected user
  if (selectedUserName) {
    return (
      <>
      <div className="mx-auto max-w-6xl px-6 pb-24 pt-28 sm:px-10">
        {/* Read-only banner */}
        <div className="mb-8 flex flex-col gap-3 rounded-2xl border border-[#50E8F4]/35 bg-[#50E8F4]/10 px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-3">
            {viewedProfile ? (
              <UserAvatar profile={viewedProfile} size={36} />
            ) : (
              <Eye className="h-4 w-4 shrink-0 text-[#50E8F4]" />
            )}
            <div>
              <p className="flex flex-wrap items-center gap-2 text-sm font-medium text-[#C7F8FE]">
                <span>
                  Viewing <span className="font-semibold text-[#C7F8FE]">{viewedProfile?.name ?? selectedUserName}</span>&apos;s research — read-only
                </span>
                {viewedProfile?.role === 'admin' && <AdminBadge />}
              </p>
              {viewedProfile?.bio && (
                <p className="mt-0.5 text-xs text-[#8FB8C4]">{viewedProfile.bio}</p>
              )}
            </div>
          </div>
          <div className="flex items-center gap-2 self-start sm:self-auto">
            {isAdmin && viewedProfile && viewedProfile.id !== currentUserId && (
              <button
                type="button"
                disabled={roleBusyId === viewedProfile.id}
                onClick={() => void toggleAdminRole(viewedProfile.id, viewedProfile.role)}
                className="btn-tactile inline-flex items-center gap-1.5 rounded-full border border-[#50E8F4]/50 bg-[#50E8F4]/12 px-4 py-1.5 font-mono-tech text-[11px] text-[#C7F8FE] hover:bg-[#50E8F4]/20 disabled:opacity-50"
              >
                {viewedProfile.role === 'admin' ? (
                  <ShieldOff className="h-3.5 w-3.5" />
                ) : (
                  <ShieldCheck className="h-3.5 w-3.5" />
                )}
                {roleBusyId === viewedProfile.id
                  ? 'Working…'
                  : viewedProfile.role === 'admin'
                    ? 'Remove admin'
                    : 'Make admin'}
              </button>
            )}
            {isAdmin &&
              viewedProfile &&
              viewedProfile.id !== currentUserId &&
              viewedProfile.role !== 'admin' && (
                <button
                  type="button"
                  onClick={() => askDeleteUser(viewedProfile.id, viewedProfile.name)}
                  className="btn-tactile inline-flex items-center gap-1.5 rounded-full border border-[#50E8F4]/50 bg-[#50E8F4]/12 px-4 py-1.5 font-mono-tech text-[11px] text-[#C7F8FE] hover:bg-[#50E8F4]/20"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  Delete user
                </button>
              )}
            <button
              type="button"
              onClick={onBackToUsers}
              className="btn-tactile inline-flex items-center gap-1.5 rounded-full border border-[#50E8F4]/15 bg-[#001619] px-4 py-1.5 font-mono-tech text-[11px] text-[#C7F8FE] hover:border-[#50E8F4]/50"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Back to Users
            </button>
          </div>
        </div>

        {loadingUser ? (
          <div className="space-y-4">
            <div className="skeleton-shimmer h-32 rounded-3xl border border-[#50E8F4]/10" />
            <div className="skeleton-shimmer h-32 rounded-3xl border border-[#50E8F4]/10" />
          </div>
        ) : userError ? (
          <div className="rounded-3xl border border-[#50E8F4]/30 bg-[#001619] p-10 text-center">
            <p className="text-sm text-[#50E8F4]">{userError}</p>
            <button
              type="button"
              onClick={() => loadViewedUser(selectedUserName)}
              className="btn-tactile mt-4 inline-flex items-center gap-2 rounded-full border border-[#50E8F4]/15 bg-[#00202A] px-4 py-2 font-mono-tech text-xs text-[#C7F8FE]"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Retry
            </button>
          </div>
        ) : viewedProfile?.isPublic === false && viewedProfile.id !== currentUserId && !isAdmin ? (
          <div className="rounded-3xl border border-[#50E8F4]/10 bg-[#001619] p-10 text-center">
            <Lock className="mx-auto h-8 w-8 text-[#7FA8B5]" />
            <p className="mt-3 text-sm font-medium text-[#C7F8FE]">
              {viewedProfile.name}&apos;s research is private
            </p>
            <p className="mt-1.5 text-xs leading-relaxed text-[#8FB8C4]">
              This user turned off &ldquo;Show my research to other users&rdquo; in their Profile.
            </p>
            {viewedProfile && <div className="mt-5 flex justify-center"><ProfileLinksRow profile={viewedProfile} /></div>}
          </div>
        ) : (
          <div className="-mt-20">
            <MyResearchSection
              books={viewedBooks}
              onSelectBook={onSelectReadOnlyBook}
              onOpenAddBook={() => {}}
              onDeleteBook={() => {}}
              isReadOnly
            />
            <div className="-mt-16">
              <CommandsSection
                commands={viewedCommands}
                onAddCommand={() => {}}
                onUpdateCommand={() => {}}
                onDeleteCommand={() => {}}
                isReadOnly
              />
            </div>
          </div>
        )}
      </div>
      {deleteUserModal}
      </>
    );
  }

  return (
    <>
    <motion.div
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.3 }}
      className="mx-auto max-w-6xl px-6 pb-24 pt-28 sm:px-10"
    >
      <div className="mb-10 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h2 className="font-display text-[clamp(2rem,3.6vw,2.9rem)] font-semibold tracking-[-0.03em] text-[#C7F8FE]">
            Users
          </h2>
          <p className="mt-2 text-sm text-[#8FB8C4]">
            Browse community operators and inspect their books, notes, and commands in read-only mode. Some operators keep their research private.
          </p>
        </div>

        {/* Search */}
        <div className="relative w-full sm:w-64">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#7FA8B5]" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search users..."
            className="w-full rounded-full border border-white/12 bg-[#001619] py-2 pl-10 pr-4 text-sm text-[#C7F8FE] placeholder-[#4E7684] focus:border-[#50E8F4]/60 focus:outline-none"
          />
        </div>
      </div>

      {loadingList ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {[1, 2, 3].map((i) => (
            <div
              key={i}
              className="skeleton-shimmer h-44 rounded-2xl border border-[#50E8F4]/10 p-5"
            />
          ))}
        </div>
      ) : listError ? (
        <div className="rounded-3xl border border-[#50E8F4]/30 bg-[#001619] p-10 text-center">
          <p className="text-sm text-[#50E8F4]">{listError}</p>
          <button
            type="button"
            onClick={loadUsers}
            className="btn-tactile mt-4 inline-flex items-center gap-2 rounded-full border border-[#50E8F4]/15 bg-[#00202A] px-4 py-2 font-mono-tech text-xs text-[#C7F8FE]"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Retry
          </button>
        </div>
      ) : filteredUsers.length <= 1 && users.length <= 1 ? (
        <div className="rounded-3xl border border-dashed border-white/12 bg-[#001619]/60 px-6 py-16 text-center">
          <Users className="mx-auto h-8 w-8 text-[#7FA8B5]" />
          <p className="mt-3 text-sm text-[#8FB8C4]">
            No other users have joined yet. Share the link so teammates can create an account.
          </p>
        </div>
      ) : filteredUsers.length === 0 ? (
        <div className="rounded-3xl border border-dashed border-white/12 bg-[#001619]/60 px-6 py-12 text-center">
          <p className="text-sm text-[#8FB8C4]">No users match &ldquo;{search}&rdquo;.</p>
        </div>
      ) : (
        <motion.div
          variants={{ hidden: {}, visible: { transition: { staggerChildren: 0.04 } } }}
          initial="hidden"
          animate="visible"
          className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3"
        >
          {filteredUsers.map((user, i) => {
            const isSelf = user.id === currentUserId;
            const isPrivate = user.isPublic === false && !isSelf && !isAdmin;
            const joinedDate = new Date(user.createdAt).toLocaleDateString('en-US', {
              month: 'short',
              day: 'numeric',
              year: 'numeric',
            });
            const cardInner = (
              <>
                <div className="flex items-center justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <UserAvatar profile={user} size={40} />
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="font-display text-base font-semibold text-[#C7F8FE] group-hover:text-[#C7F8FE]">
                          {user.name}
                        </span>
                        {isSelf && (
                          <span className="rounded-full border border-[#50E8F4]/40 bg-[#50E8F4]/15 px-2 py-0.5 font-mono-tech text-[10px] text-[#50E8F4]">
                            You
                          </span>
                        )}
                        {user.role === 'admin' && <AdminBadge />}
                        {isPrivate && (
                          <span className="inline-flex items-center gap-1 rounded-full border border-[#50E8F4]/15 bg-white/[0.05] px-2 py-0.5 font-mono-tech text-[10px] text-[#8FB8C4]">
                            <Lock className="h-3 w-3" />
                            Private
                          </span>
                        )}
                      </div>
                      <p className="font-mono-tech text-[11px] text-[#7FA8B5]">
                        Joined {joinedDate}
                      </p>
                    </div>
                  </div>
                </div>

                {user.bio && (
                  <p className="mt-3 line-clamp-2 text-xs leading-relaxed text-[#8FB8C4]">
                    {user.bio}
                  </p>
                )}

                <ProfileLinksRow profile={user} />

                {isPrivate ? (
                  <p className="mt-4 border-t border-white/[0.06] pt-3 text-[11px] text-[#7FA8B5]">
                    This user keeps their research private.
                  </p>
                ) : (
                  <div className="mt-5 grid grid-cols-3 gap-2 border-t border-white/[0.06] pt-3 font-mono-tech text-[11px] text-[#8FB8C4]">
                    <div className="flex items-center gap-1.5">
                      <BookOpen className="h-3.5 w-3.5 text-[#50E8F4]" />
                      <span>{user.bookCount} books</span>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <FileText className="h-3.5 w-3.5 text-[#50E8F4]" />
                      <span>{user.noteCount} notes</span>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <Terminal className="h-3.5 w-3.5 text-[#50E8F4]" />
                      <span>{user.commandCount} cmds</span>
                    </div>
                  </div>
                )}
              </>
            );
            const cardVariants = {
              hidden: { opacity: 0, y: 12 },
              visible: {
                opacity: 1,
                y: 0,
                transition: { duration: 0.35, ease: [0.16, 1, 0.3, 1] as const },
              },
            };
            const showDeleteUser =
              isAdmin && !isSelf && user.role !== 'admin';
            const showRoleToggle = isAdmin && !isSelf;
            return (
              <motion.div key={user.id} variants={cardVariants} className="relative">
                {isPrivate ? (
                  <div className="h-full rounded-2xl border border-[#50E8F4]/10 bg-[#001619]/90 p-5 text-left">
                    {cardInner}
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() =>
                      isSelf ? onNavigateToMyResearch() : onSelectUser(user.name)
                    }
                    className="group block h-full w-full rounded-2xl border border-[#50E8F4]/10 bg-[#001619]/90 p-5 text-left transition-all duration-200 hover:-translate-y-0.5 hover:border-[#50E8F4]/40 hover:bg-[#12141B]"
                  >
                    {cardInner}
                  </button>
                )}
                {showRoleToggle && (
                  <button
                    type="button"
                    disabled={roleBusyId === user.id}
                    onClick={() => void toggleAdminRole(user.id, user.role)}
                    aria-label={
                      user.role === 'admin'
                        ? `Remove admin from ${user.name}`
                        : `Make ${user.name} admin`
                    }
                    title={user.role === 'admin' ? 'Remove admin' : 'Make admin'}
                    className={`absolute right-3 flex items-center gap-1 rounded-full border border-[#50E8F4]/45 bg-[#001619]/95 px-2.5 py-1 font-mono-tech text-[10px] text-[#C7F8FE] transition-colors hover:bg-[#50E8F4]/20 focus:outline-none focus:ring-2 focus:ring-[#50E8F4]/60 disabled:opacity-50 ${
                      showDeleteUser ? 'top-11' : 'top-3'
                    }`}
                  >
                    {user.role === 'admin' ? (
                      <ShieldOff className="h-3 w-3" />
                    ) : (
                      <ShieldCheck className="h-3 w-3" />
                    )}
                    {roleBusyId === user.id
                      ? 'Working…'
                      : user.role === 'admin'
                        ? 'Remove admin'
                        : 'Make admin'}
                  </button>
                )}
                {showDeleteUser && (
                  <button
                    type="button"
                    onClick={() => askDeleteUser(user.id, user.name)}
                    aria-label={`Delete user ${user.name}`}
                    title="Delete user"
                    className="absolute right-3 top-3 flex items-center gap-1 rounded-full border border-[#50E8F4]/45 bg-[#001619]/95 px-2.5 py-1 font-mono-tech text-[10px] text-[#C7F8FE] transition-colors hover:bg-[#50E8F4]/20 focus:outline-none focus:ring-2 focus:ring-[#50E8F4]/60"
                  >
                    <Trash2 className="h-3 w-3" />
                    Delete user
                  </button>
                )}
              </motion.div>
            );
          })}
        </motion.div>
      )}
    </motion.div>
    {deleteUserModal}
    </>
  );
}
