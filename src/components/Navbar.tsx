import { useEffect, useRef, useState } from 'react';
import { Menu, X, BookOpen, Terminal, Wrench, Layers, MessagesSquare, Users, LogOut, UserRound } from 'lucide-react';
import { motion, AnimatePresence, useReducedMotion } from 'motion/react';
import { cn } from '@/lib/utils';
import { isLegacyEmail, type UserProfile } from '@/lib/vaultApi';
import { UserAvatar } from '@/components/ProfilePage';
import { LogoMark } from '@/components/Logo';

export type VaultTabId = 'overview' | 'my-research' | 'commands' | 'tools' | 'users' | 'chat';

export const TAB_ORDER: VaultTabId[] = ['overview', 'my-research', 'commands', 'tools', 'users', 'chat'];

interface NavbarProps {
  activeTab: VaultTabId;
  onSelectTab: (tab: VaultTabId) => void;
  profile?: UserProfile | null;
  onOpenProfile?: () => void;
  onLogout?: () => void;
  /** Unread group-chat messages, shown as a digit on the Chat tab. */
  unreadChatCount?: number;
  /** Bumped when a chat message arrives off-tab, to replay the glow. */
  chatGlowKey?: number;
}

const NAV_TABS: {
  id: VaultTabId;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}[] = [
  { id: 'overview', label: 'Overview', icon: Layers },
  { id: 'my-research', label: 'My Research', icon: BookOpen },
  { id: 'commands', label: 'Commands', icon: Terminal },
  { id: 'tools', label: 'Tools', icon: Wrench },
  { id: 'users', label: 'Users', icon: Users },
  { id: 'chat', label: 'Chat', icon: MessagesSquare },
];

export function AdminBadge() {
  return (
    <span className="rounded-full border border-[#50E8F4]/50 bg-[#50E8F4]/15 px-2 py-0.5 font-mono-tech text-[10px] font-semibold uppercase tracking-[0.08em] text-[#50E8F4]">
      Admin
    </span>
  );
}

export function Navbar({ activeTab, onSelectTab, profile, onOpenProfile, onLogout, unreadChatCount = 0, chatGlowKey = 0 }: NavbarProps) {
  const [mobileOpen, setMobileOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const prefersReduced = useReducedMotion();
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!menuOpen) return;
    const onClick = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMenuOpen(false);
    };
    document.addEventListener('mousedown', onClick);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onClick);
      document.removeEventListener('keydown', onKey);
    };
  }, [menuOpen]);

  const handleSelect = (tab: VaultTabId) => {
    setMobileOpen(false);
    onSelectTab(tab);
  };

  const openProfile = () => {
    setMenuOpen(false);
    setMobileOpen(false);
    onOpenProfile?.();
  };

  return (
    <header className="fixed inset-x-0 top-0 z-50 border-b border-white/[0.07] bg-[#001619]/95">
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-6 sm:px-10">
        {/* Cyber Vault Brand */}
        <button
          type="button"
          onClick={() => handleSelect('overview')}
          className="group flex items-center gap-3 text-left focus-visible:outline-none"
        >
          <span className="flex h-8 w-8 items-center justify-center rounded-lg border border-[#50E8F4]/50 bg-[#001619] transition-transform duration-200 ease-[var(--ease-out)] group-hover:scale-105">
            <LogoMark className="h-4 w-4 text-[#50E8F4]" />
          </span>
          <span className="font-display text-[17px] font-medium tracking-[-0.02em] text-[#C7F8FE]">
            Cyber <span className="text-[#8FB8C4]">Vault</span>
          </span>
        </button>

        {/* Desktop Tabs with gliding active pill */}
        <nav aria-label="Primary Navigation" className="hidden items-center gap-1.5 md:flex">
          {NAV_TABS.map((tab) => {
            const isActive = activeTab === tab.id;
            const Icon = tab.icon;
            return (
              <button
                key={tab.id}
                type="button"
                data-nav-id={tab.id}
                aria-current={isActive ? 'page' : undefined}
                onClick={() => handleSelect(tab.id)}
                className={cn(
                  'relative flex items-center gap-2 rounded-full px-4 py-2 text-sm font-medium transition-colors duration-150 ease-[var(--ease-out)]',
                  isActive ? 'text-[#C7F8FE]' : 'text-[#8FB8C4] hover:text-[#C7F8FE]'
                )}
              >
                {isActive && (
                  <motion.span
                    layoutId="vault-nav-pill"
                    transition={
                      prefersReduced
                        ? { duration: 0.1 }
                        : { type: 'spring', stiffness: 460, damping: 32, mass: 0.65 }
                    }
                    className="absolute inset-0 rounded-full border border-[#50E8F4]/45 bg-[#50E8F4]/15 shadow-[0_0_16px_rgba(80,232,244,0.18)]"
                  />
                )}
                <span className="relative z-10">
                  {tab.id === 'chat' && chatGlowKey > 0 && !isActive && !prefersReduced && (
                    <motion.span
                      key={chatGlowKey}
                      aria-hidden="true"
                      initial={{ opacity: 0.9, scale: 0.7 }}
                      animate={{ opacity: 0, scale: 2.1 }}
                      transition={{ duration: 1.1, ease: 'easeOut' }}
                      className="absolute inset-0 rounded-full bg-[#50E8F4]/70 blur-[6px]"
                    />
                  )}
                  <Icon
                    className={cn(
                      'relative h-3.5 w-3.5 transition-colors duration-150',
                      isActive || (tab.id === 'chat' && unreadChatCount > 0)
                        ? 'text-[#50E8F4]'
                        : 'text-[#8FB8C4]'
                    )}
                  />
                  {tab.id === 'chat' && unreadChatCount > 0 && !isActive && (
                    <motion.span
                      key={unreadChatCount}
                      initial={prefersReduced ? { opacity: 0 } : { scale: 0.4, opacity: 0 }}
                      animate={{ scale: 1, opacity: 1 }}
                      transition={
                        prefersReduced
                          ? { duration: 0.12 }
                          : { type: 'spring', stiffness: 500, damping: 18 }
                      }
                      aria-label={`${unreadChatCount} unread chat messages`}
                      className="absolute -right-2.5 -top-2.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-gradient-to-r from-[#50E8F4] to-[#35C4D8] px-1 font-mono-tech text-[9px] font-bold leading-none text-[#001619] shadow-[0_0_10px_rgba(80,232,244,0.7)]"
                    >
                      {unreadChatCount > 99 ? '99+' : unreadChatCount}
                    </motion.span>
                  )}
                </span>
                <span className="relative z-10">{tab.label}</span>
              </button>
            );
          })}
        </nav>

        {/* Avatar menu (Desktop) */}
        {profile && (
          <div ref={menuRef} className="relative hidden items-center gap-2.5 md:flex">
            {profile.role === 'admin' && <AdminBadge />}
            <button
              type="button"
              onClick={() => setMenuOpen((v) => !v)}
              aria-haspopup="menu"
              aria-expanded={menuOpen}
              aria-label="Account menu"
              className="btn-tactile flex h-9 w-9 items-center justify-center overflow-hidden rounded-full border border-[#50E8F4]/15 leading-none transition-colors hover:border-[#50E8F4]/50 focus-visible:outline-none"
            >
              <UserAvatar profile={profile} size={36} />
            </button>
            <AnimatePresence>
              {menuOpen && (
                <motion.div
                  role="menu"
                  initial={{ opacity: 0, y: -4, scale: 0.98 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, y: -4, scale: 0.98 }}
                  transition={{ duration: 0.15, ease: [0.23, 1, 0.32, 1] }}
                  className="absolute right-0 top-full z-50 mt-2 w-56 overflow-hidden rounded-2xl border border-[#50E8F4]/10 bg-[#001619]/95 shadow-2xl"
                >
                  <div className="flex items-center gap-3 border-b border-white/[0.07] px-4 py-3">
                    <UserAvatar profile={profile} size={36} />
                    <div className="min-w-0">
                      <p className="flex items-center gap-2 truncate text-sm font-semibold text-[#C7F8FE]">
                        <span className="truncate">{profile.name}</span>
                        {profile.role === 'admin' && <AdminBadge />}
                      </p>
                      {profile.email && !isLegacyEmail(profile.email) && (
                        <p className="truncate text-[11px] text-[#8FB8C4]">
                          {profile.email}
                        </p>
                      )}
                    </div>
                  </div>
                  <div className="p-1.5">
                    <button
                      type="button"
                      role="menuitem"
                      onClick={openProfile}
                      className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-sm text-[#C7F8FE] transition-colors hover:bg-white/[0.05]"
                    >
                      <UserRound className="h-4 w-4 text-[#50E8F4]" />
                      Profile
                    </button>
                    {onLogout && (
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          setMenuOpen(false);
                          onLogout();
                        }}
                        className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-sm text-[#8FB8C4] transition-colors hover:bg-white/[0.05] hover:text-[#C7F8FE]"
                      >
                        <LogOut className="h-4 w-4" />
                        Log out
                      </button>
                    )}
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        )}

        {/* Mobile Menu Toggle */}
        <button
          type="button"
          onClick={() => setMobileOpen((prev) => !prev)}
          aria-expanded={mobileOpen}
          aria-label="Toggle navigation menu"
          className="btn-tactile relative flex h-10 w-10 items-center justify-center rounded-full border border-white/12 bg-[#001619] text-[#C7F8FE] md:hidden"
        >
          {mobileOpen ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}
          {unreadChatCount > 0 && activeTab !== 'chat' && (
            <span className="absolute -right-1 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-gradient-to-r from-[#50E8F4] to-[#35C4D8] px-1 font-mono-tech text-[9px] font-bold leading-none text-[#001619] shadow-[0_0_10px_rgba(80,232,244,0.7)]">
              {unreadChatCount > 99 ? '99+' : unreadChatCount}
            </span>
          )}
        </button>
      </div>

      {/* Mobile Drawer */}
      <AnimatePresence>
        {mobileOpen && (
          <motion.div
            initial={{ opacity: 0, y: -6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            transition={{ duration: 0.2, ease: [0.23, 1, 0.32, 1] }}
            className="border-t border-[#50E8F4]/10 bg-[#001619]/95 px-6 py-4 md:hidden"
          >
            <div className="flex flex-col gap-1.5">
              {NAV_TABS.map((tab) => {
                const Icon = tab.icon;
                const isActive = activeTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    aria-current={isActive ? 'page' : undefined}
                    onClick={() => handleSelect(tab.id)}
                    className={cn(
                      'relative flex items-center gap-3 rounded-xl px-4 py-3 text-left text-sm font-medium transition-colors duration-150',
                      isActive ? 'text-[#C7F8FE]' : 'text-[#8FB8C4] hover:bg-white/[0.04] hover:text-[#C7F8FE]'
                    )}
                  >
                    {isActive && (
                      <motion.span
                        layoutId="vault-mobile-nav-pill"
                        transition={
                          prefersReduced
                            ? { duration: 0.1 }
                            : { type: 'spring', stiffness: 460, damping: 32, mass: 0.65 }
                        }
                        className="absolute inset-0 rounded-xl border border-[#50E8F4]/40 bg-[#50E8F4]/15"
                      />
                    )}
                    <span className="relative z-10">
                      <Icon className={cn('h-4 w-4', isActive || (tab.id === 'chat' && unreadChatCount > 0) ? 'text-[#50E8F4]' : 'text-[#8FB8C4]')} />
                      {tab.id === 'chat' && unreadChatCount > 0 && !isActive && (
                        <span className="absolute -right-2.5 -top-2.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-gradient-to-r from-[#50E8F4] to-[#35C4D8] px-1 font-mono-tech text-[9px] font-bold leading-none text-[#001619] shadow-[0_0_10px_rgba(80,232,244,0.7)]">
                          {unreadChatCount > 99 ? '99+' : unreadChatCount}
                        </span>
                      )}
                    </span>
                    <span className="relative z-10">{tab.label}</span>
                  </button>
                );
              })}
              {profile && (
                <div className="mt-2 flex items-center justify-between border-t border-[#50E8F4]/10 pt-3 px-2">
                  <button
                    type="button"
                    onClick={openProfile}
                    className="flex items-center gap-3 text-left"
                  >
                    <UserAvatar profile={profile} size={36} />
                    <span className="text-sm font-medium text-[#C7F8FE]">{profile.name}</span>
                    {profile.role === 'admin' && <AdminBadge />}
                  </button>
                  {onLogout && (
                    <button
                      type="button"
                      onClick={() => {
                        setMobileOpen(false);
                        onLogout();
                      }}
                      className="flex items-center gap-1.5 rounded-lg border border-[#50E8F4]/10 bg-[#001619] px-3 py-1.5 text-xs font-medium text-[#8FB8C4] hover:text-[#C7F8FE]"
                    >
                      <LogOut className="h-3.5 w-3.5" />
                      <span>Log out</span>
                    </button>
                  )}
                </div>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </header>
  );
}
