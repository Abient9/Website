import { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion, useInView, useReducedMotion } from 'motion/react';
import {
  ArrowRight,
  BookOpen,
  Compass,
  Maximize,
  Minus,
  Plus,
  ExternalLink,
  ShieldCheck,
  Terminal,
  Wrench,
  Users,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import type { VaultTabId } from '@/components/Navbar';
import type { BookEntry, CommandEntry } from '@/data/vaultData';
import type { UserSummary } from '@/lib/vaultApi';

interface OverviewSectionsProps {
  books: BookEntry[];
  commands: CommandEntry[];
  userCount?: number;
  users?: UserSummary[];
  onOpenTab: (tab: VaultTabId) => void;
  onOpenBook: (book: BookEntry, expandedNoteId?: string | null) => void;
  onSelectUser?: (name: string) => void;
}

const SECURITY_TIPS = [
  'Never trust user input. Validate it on the server, not only in the browser.',
  'Use parameterized queries so user input can never change the meaning of a SQL command.',
  'Store passwords with a slow hash such as bcrypt or Argon2, never plain SHA-256.',
  'Give every account and service only the permissions it really needs (least privilege).',
  'Keep dependencies updated and review what you install. Many breaches start in a library.',
  'Never commit secrets (API keys, passwords, tokens) to git. If one leaks, rotate it.',
  'Use HTTPS everywhere, and turn on multi-factor authentication where you can.',
  'Escape or sanitize output to prevent cross-site scripting (XSS).',
  'Log security events, but never log passwords, tokens or full card numbers.',
  'Assume every attacker has read your source code. Security should not depend on secrecy.',
] as const;

const RESEARCH_RECOMMENDATIONS = [
  {
    name: 'TryHackMe',
    category: 'ETHICAL HACKING',
    level: 'Beginner friendly',
    description:
      'Guided rooms and learning paths for networking, Linux, web hacking and SOC skills — the easiest place to start hands-on practice.',
    url: 'https://tryhackme.com',
  },
  {
    name: 'Hack The Box',
    category: 'ETHICAL HACKING',
    level: 'Intermediate',
    description:
      'Realistic machines and challenges to practise penetration testing against legal targets, plus structured Academy courses.',
    url: 'https://www.hackthebox.com',
  },
  {
    name: 'PortSwigger Web Security Academy',
    category: 'CYBER SECURITY',
    level: 'All levels',
    description:
      'Free labs from the makers of Burp Suite covering SQL injection, XSS, SSRF, authentication flaws and more, with clear write-ups.',
    url: 'https://portswigger.net/web-security',
  },
  {
    name: 'OverTheWire',
    category: 'ETHICAL HACKING',
    level: 'Beginner friendly',
    description:
      'Classic wargames like Bandit that teach Linux, SSH, permissions and shell skills level by level over a real terminal.',
    url: 'https://overthewire.org/wargames',
  },
  {
    name: 'picoCTF',
    category: 'ETHICAL HACKING',
    level: 'Beginner friendly',
    description:
      'Carnegie Mellon’s free CTF platform with hundreds of practice challenges in web, crypto, forensics, binary exploitation and more.',
    url: 'https://picoctf.org',
  },
  {
    name: 'OWASP Web Security Testing Guide',
    category: 'CYBER SECURITY',
    level: 'Reference',
    description:
      'The standard reference for how web application security testing is done properly — what to test, why, and how.',
    url: 'https://owasp.org/www-project-web-security-testing-guide',
  },
  {
    name: 'CTFtime',
    category: 'ETHICAL HACKING',
    level: 'Community',
    description:
      'Find upcoming capture-the-flag competitions, team rankings and write-ups from past events to learn real techniques.',
    url: 'https://ctftime.org',
  },
  {
    name: 'VulnHub',
    category: 'ETHICAL HACKING',
    level: 'Intermediate',
    description:
      'Downloadable vulnerable virtual machines to attack safely in your own lab and practise full compromise chains offline.',
    url: 'https://www.vulnhub.com',
  },
  {
    name: 'Exploit Database',
    category: 'CYBER SECURITY',
    level: 'Reference',
    description:
      'A public archive of exploits and proof-of-concept code — useful for researching how real vulnerabilities are exploited and patched.',
    url: 'https://www.exploit-db.com',
  },
] as const;

/** Three recommendations a day, rotating through the pool. */
function getDailyRecommendations() {
  const now = new Date();
  const startOfYear = new Date(now.getFullYear(), 0, 0);
  const dayOfYear = Math.floor((now.getTime() - startOfYear.getTime()) / 86400000);
  const start = (dayOfYear * 3) % RESEARCH_RECOMMENDATIONS.length;
  return [0, 1, 2].map(
    (i) => RESEARCH_RECOMMENDATIONS[(start + i) % RESEARCH_RECOMMENDATIONS.length]
  );
}

function getTipOfTheDay(): string {
  const now = new Date();
  const startOfYear = new Date(now.getFullYear(), 0, 0);
  const diffMs = now.getTime() - startOfYear.getTime();
  const dayOfYear = Math.floor(diffMs / 86400000);
  return SECURITY_TIPS[dayOfYear % SECURITY_TIPS.length];
}

function CountUpNumber({ target }: { target: number }) {
  const ref = useRef<HTMLSpanElement>(null);
  const inView = useInView(ref, { once: true, amount: 0.4 });
  const prefersReduced = useReducedMotion();
  const [display, setDisplay] = useState(0);

  useEffect(() => {
    if (!inView) return;
    if (prefersReduced || target === 0) {
      setDisplay(target);
      return;
    }

    let rafId = 0;
    const duration = 650;
    const start = performance.now();

    const step = (now: number) => {
      const t = Math.min(1, (now - start) / duration);
      const eased = 1 - Math.pow(1 - t, 3);
      setDisplay(Math.round(target * eased));
      if (t < 1) {
        rafId = requestAnimationFrame(step);
      }
    };

    rafId = requestAnimationFrame(step);
    return () => cancelAnimationFrame(rafId);
  }, [inView, target, prefersReduced]);

  return <span ref={ref}>{display}</span>;
}

type RecentItem =
  | {
      id: string;
      badge: 'BOOK';
      title: string;
      updatedAt: string;
      book: BookEntry;
    }
  | {
      id: string;
      badge: 'NOTE';
      title: string;
      updatedAt: string;
      book: BookEntry;
      noteId: string;
    }
  | {
      id: string;
      badge: 'WINDOWS' | 'LINUX';
      title: string;
      updatedAt: string;
    };

/* ------------------------------------------------------------------ */
/* Vertical cyber hover tree for the stat cards: root on top, trunk    */
/* running down, glowing circuit branches revealing node by node.      */
/* ------------------------------------------------------------------ */

interface TreeNode {
  id: string;
  label: string;
  detail?: string;
  children?: TreeNode[];
  onClick?: () => void;
}

interface PlacedNode {
  node: TreeNode;
  depth: number;
  x: number;
  y: number;
  index: number;
  parent?: PlacedNode;
}

const LEAF_SLOT = 208;
const LEVEL_HEIGHT = 118;

/** Classic top-down tree graph: root at the top centre, branches
 *  spreading down level by level, leaves along the bottom. */
function layoutTree(root: TreeNode): { placed: PlacedNode[]; width: number; height: number } {
  const placed: PlacedNode[] = [];
  let leafCursor = 0;
  let maxDepth = 0;
  let order = 0;

  const place = (node: TreeNode, depth: number, parent?: PlacedNode): PlacedNode => {
    maxDepth = Math.max(maxDepth, depth);
    const me: PlacedNode = {
      node,
      depth,
      x: 0,
      y: 44 + depth * LEVEL_HEIGHT,
      index: order++,
      parent,
    };
    placed.push(me);
    const kids = node.children ?? [];
    if (kids.length === 0) {
      me.x = leafCursor * LEAF_SLOT + LEAF_SLOT / 2;
      leafCursor += 1;
    } else {
      const placedKids = kids.map((kid) => place(kid, depth + 1, me));
      me.x = (placedKids[0].x + placedKids[placedKids.length - 1].x) / 2;
    }
    return me;
  };

  place(root, 0);
  const width = Math.max(leafCursor * LEAF_SLOT, 720);
  // Centre a narrow tree inside the minimum width.
  const shift = (width - leafCursor * LEAF_SLOT) / 2;
  if (shift > 0) placed.forEach((p) => (p.x += shift));
  return { placed, width, height: 96 + maxDepth * LEVEL_HEIGHT };
}

function branchPath(parent: PlacedNode, child: PlacedNode): string {
  const startY = parent.y + 22;
  const endY = child.y - 22;
  const midY = (startY + endY) / 2;
  return `M ${parent.x} ${startY} C ${parent.x} ${midY}, ${child.x} ${midY}, ${child.x} ${endY}`;
}

function StatTree({ root, prefersReduced }: { root: TreeNode; prefersReduced: boolean }) {
  const { placed, width, height } = useMemo(() => layoutTree(root), [root]);
  const viewportRef = useRef<HTMLDivElement>(null);
  const [view, setView] = useState({ x: 0, y: 0, k: 1 });
  const [viewportHeight, setViewportHeight] = useState(300);
  const dragRef = useRef<{ startX: number; startY: number; viewX: number; viewY: number; moved: boolean } | null>(null);

  const fitView = () => {
    const el = viewportRef.current;
    if (!el) return;
    const k = Math.min(1, (el.clientWidth - 24) / width);
    const vh = Math.round(Math.min(460, Math.max(175, height * k + 28)));
    setViewportHeight(vh);
    setView({ x: (el.clientWidth - width * k) / 2, y: Math.max(8, (vh - height * k) / 2), k });
  };

  // Start fitted so the whole tree is in view, like a map.
  useEffect(() => {
    const raf = requestAnimationFrame(fitView);
    const timer = setTimeout(fitView, 90);
    return () => {
      cancelAnimationFrame(raf);
      clearTimeout(timer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [root]);

  const zoomAt = (cx: number, cy: number, factor: number) => {
    setView((v) => {
      const k = Math.min(2.4, Math.max(0.18, v.k * factor));
      const ratio = k / v.k;
      return { k, x: cx - (cx - v.x) * ratio, y: cy - (cy - v.y) * ratio };
    });
  };

  // Scroll to zoom (non-passive so the page does not scroll instead).
  useEffect(() => {
    const el = viewportRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const rect = el.getBoundingClientRect();
      zoomAt(e.clientX - rect.left, e.clientY - rect.top, e.deltaY < 0 ? 1.14 : 1 / 1.14);
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, []);

  const onPointerDown = (e: React.PointerEvent) => {
    dragRef.current = { startX: e.clientX, startY: e.clientY, viewX: view.x, viewY: view.y, moved: false };
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
  };
  const onPointerMove = (e: React.PointerEvent) => {
    const drag = dragRef.current;
    if (!drag) return;
    const dx = e.clientX - drag.startX;
    const dy = e.clientY - drag.startY;
    if (Math.abs(dx) + Math.abs(dy) > 4) drag.moved = true;
    if (drag.moved) setView((v) => ({ ...v, x: drag.viewX + dx, y: drag.viewY + dy }));
  };
  const endDrag = () => {
    // Keep `moved` readable for the click that follows pointerup.
    setTimeout(() => (dragRef.current = null), 0);
  };

  const zoomButton =
    'btn-tactile flex h-8 w-8 items-center justify-center rounded-lg border border-white/15 bg-[#0D0E12]/90 text-[#F3F4F6] backdrop-blur transition-colors hover:border-[#A78BFA]/70 hover:text-[#C4B5FD]';

  return (
    <div
      ref={viewportRef}
      role="application"
      aria-label="Tree map. Drag to move, scroll to zoom."
      className="relative cursor-grab overflow-hidden rounded-xl active:cursor-grabbing"
      style={{
        height: viewportHeight,
        touchAction: 'none',
        backgroundImage:
          'linear-gradient(rgba(167,139,250,0.045) 1px, transparent 1px), linear-gradient(90deg, rgba(167,139,250,0.045) 1px, transparent 1px), radial-gradient(ellipse 55% 45% at 50% 0%, rgba(225,29,46,0.12), transparent 70%), radial-gradient(ellipse 60% 50% at 50% 100%, rgba(167,139,250,0.08), transparent 70%)',
        backgroundSize: '34px 34px, 34px 34px, 100% 100%, 100% 100%',
      }}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={endDrag}
      onPointerCancel={endDrag}
      onClickCapture={(e) => {
        if (dragRef.current?.moved) {
          e.preventDefault();
          e.stopPropagation();
        }
      }}
    >
      <div className="absolute right-3 top-3 z-10 flex gap-1.5" onPointerDown={(e) => e.stopPropagation()}>
        <button
          type="button"
          aria-label="Zoom in"
          className={zoomButton}
          onClick={() => {
            const el = viewportRef.current;
            if (el) zoomAt(el.clientWidth / 2, el.clientHeight / 2, 1.3);
          }}
        >
          <Plus className="h-4 w-4" />
        </button>
        <button
          type="button"
          aria-label="Zoom out"
          className={zoomButton}
          onClick={() => {
            const el = viewportRef.current;
            if (el) zoomAt(el.clientWidth / 2, el.clientHeight / 2, 1 / 1.3);
          }}
        >
          <Minus className="h-4 w-4" />
        </button>
        <button type="button" aria-label="Fit whole tree in view" className={zoomButton} onClick={fitView}>
          <Maximize className="h-4 w-4" />
        </button>
      </div>
      <div
        className="absolute left-0 top-0 origin-top-left"
        style={{
          width,
          height,
          transform: `translate(${view.x}px, ${view.y}px) scale(${view.k})`,
        }}
      >
        <svg
          className="absolute inset-0"
          width={width}
          height={height}
          viewBox={`0 0 ${width} ${height}`}
          aria-hidden="true"
        >
          <defs>
            <linearGradient id="tree-branch-gradient" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#FF4D58" />
              <stop offset="45%" stopColor="#C084FC" />
              <stop offset="100%" stopColor="#8B5CF6" />
            </linearGradient>
          </defs>
          {placed
            .filter((p) => p.parent)
            .map((p) => {
              const d = branchPath(p.parent as PlacedNode, p);
              const delay = prefersReduced ? 0 : p.depth * 0.38 + (p.index % 12) * 0.045;
              return (
                <g key={`branch-${p.node.id}`}>
                  <motion.path
                    d={d}
                    fill="none"
                    stroke="rgba(167,139,250,0.22)"
                    strokeWidth="6"
                    strokeLinecap="round"
                    style={{ filter: 'blur(4px)' }}
                    initial={prefersReduced ? { opacity: 0 } : { pathLength: 0, opacity: 0 }}
                    animate={{ pathLength: 1, opacity: 1 }}
                    transition={{ duration: prefersReduced ? 0.15 : 0.6, delay, ease: 'easeInOut' }}
                  />
                  <motion.path
                    d={d}
                    fill="none"
                    stroke="url(#tree-branch-gradient)"
                    strokeWidth={p.depth <= 1 ? 2.4 : 1.8}
                    strokeLinecap="round"
                    style={{ filter: 'drop-shadow(0 0 5px rgba(167,139,250,0.55))' }}
                    initial={prefersReduced ? { opacity: 0 } : { pathLength: 0, opacity: 0 }}
                    animate={{ pathLength: 1, opacity: 1 }}
                    transition={{ duration: prefersReduced ? 0.15 : 0.6, delay, ease: 'easeInOut' }}
                  />
                  {!prefersReduced && (
                    <circle
                      r="3.2"
                      fill="#DDD6FE"
                      opacity="0"
                      style={{ filter: 'drop-shadow(0 0 8px rgba(167,139,250,0.95))' }}
                    >
                      <animateMotion dur="0.6s" begin={`${delay}s`} fill="freeze" path={d} />
                      <animate
                        attributeName="opacity"
                        values="0;1;1;0.2"
                        keyTimes="0;0.15;0.8;1"
                        dur="0.6s"
                        begin={`${delay}s`}
                        fill="freeze"
                      />
                    </circle>
                  )}
                  <motion.circle
                    cx={p.x}
                    cy={p.y - 22}
                    r="3.2"
                    fill="#A78BFA"
                    style={{ filter: 'drop-shadow(0 0 6px rgba(167,139,250,0.9))' }}
                    initial={{ opacity: 0, scale: 0 }}
                    animate={{ opacity: 1, scale: 1 }}
                    transition={{ delay: delay + (prefersReduced ? 0 : 0.45), duration: 0.22 }}
                  />
                </g>
              );
            })}
        </svg>
        {placed.map((p) => {
          const isLeaf = !(p.node.children && p.node.children.length);
          return (
            <motion.button
              key={p.node.id}
              type="button"
              title={p.node.label}
              onClick={p.node.onClick}
              initial={prefersReduced ? { opacity: 0 } : { opacity: 0, y: -12, scale: 0.92 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              transition={{
                duration: 0.36,
                delay: prefersReduced
                  ? 0
                  : p.depth === 0
                    ? 0
                    : p.depth * 0.38 + (p.index % 12) * 0.045 + 0.32,
                ease: [0.23, 1, 0.32, 1],
              }}
              className={cn(
                'absolute flex items-center justify-center gap-2 rounded-full border px-4 py-2.5 text-center transition-colors',
                p.depth === 0
                  ? 'border-[#E11D2E]/70 bg-[#E11D2E]/18 shadow-[0_0_28px_rgba(225,29,46,0.32)] hover:bg-[#E11D2E]/28'
                  : 'border-[#A78BFA]/35 bg-[#0B1216]/94 shadow-[0_6px_20px_rgba(0,0,0,0.45)] hover:border-[#A78BFA]/75 hover:bg-[#0E1A20] hover:shadow-[0_0_20px_rgba(167,139,250,0.28)]'
              )}
              style={{
                left: p.x,
                top: p.y,
                width: p.depth === 0 ? 320 : isLeaf ? 196 : 280,
                marginLeft: -(p.depth === 0 ? 320 : isLeaf ? 196 : 280) / 2,
                marginTop: -22,
              }}
            >
              <span
                aria-hidden="true"
                className={cn(
                  'h-1.5 w-1.5 shrink-0 rotate-45',
                  p.depth === 0
                    ? 'bg-[#FF4D58] shadow-[0_0_8px_rgba(255,45,66,0.9)]'
                    : 'bg-[#A78BFA] shadow-[0_0_8px_rgba(167,139,250,0.85)]'
                )}
              />
              <span
                className={cn(
                  'min-w-0 truncate',
                  p.depth === 0
                    ? 'font-display text-[15px] font-semibold text-[#F3F4F6]'
                    : 'text-[12.5px] font-medium text-[#EDE9FE]'
                )}
              >
                {p.node.label}
              </span>
              {p.node.detail && (
                <span className="shrink-0 font-mono-tech text-[10px] tracking-[0.06em] text-[#C4B5FD]">
                  {p.node.detail}
                </span>
              )}
            </motion.button>
          );
        })}
      </div>
    </div>
  );
}

/** Cap a branch list so huge vaults stay readable; overflow links onward. */
function capChildren(
  children: TreeNode[],
  cap: number,
  moreLabel: string,
  onMore?: () => void
): TreeNode[] {
  if (children.length <= cap) return children;
  return [
    ...children.slice(0, cap),
    {
      id: `more-${moreLabel}`,
      label: `+${children.length - cap} more ${moreLabel}`,
      onClick: onMore,
    },
  ];
}

export function OverviewSections({
  books,
  commands,
  userCount,
  users = [],
  onOpenTab,
  onOpenBook,
  onSelectUser,
}: OverviewSectionsProps) {
  const [activeTree, setActiveTree] = useState<string | null>(null);
  const prefersReduced = useReducedMotion();

  const recentItems = useMemo<RecentItem[]>(() => {
    const items: RecentItem[] = [];
    for (const book of books) {
      items.push({
        id: `book-${book.id}`,
        badge: 'BOOK',
        title: book.title,
        updatedAt: book.updatedAt,
        book,
      });
      for (const note of book.notes) {
        items.push({
          id: `note-${note.id}`,
          badge: 'NOTE',
          title: note.title,
          updatedAt: note.updatedAt,
          book,
          noteId: note.id,
        });
      }
    }
    for (const cmd of commands) {
      items.push({
        id: `cmd-${cmd.id}`,
        badge: cmd.os === 'windows' ? 'WINDOWS' : 'LINUX',
        title: cmd.title,
        updatedAt: cmd.updatedAt,
      });
    }
    return items
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
      .slice(0, 4);
  }, [books, commands]);

  const tipOfDay = useMemo(() => getTipOfTheDay(), []);

  const sectionAnim = prefersReduced
    ? {}
    : {
        initial: { opacity: 0, y: 16 },
        whileInView: { opacity: 1, y: 0 },
        viewport: { once: true, amount: 0.15 },
        transition: { duration: 0.45, ease: [0.23, 1, 0.32, 1] as const },
      };

  const bookNode = (book: BookEntry): TreeNode => ({
    id: `book-${book.id}`,
    label: book.title,
    detail: `${book.notes.length} note${book.notes.length === 1 ? '' : 's'}`,
    onClick: () => {
      onOpenTab('my-research');
      onOpenBook(book, null);
    },
    children: capChildren(
      book.notes.map((note) => ({
        id: `note-${note.id}`,
        label: note.title,
        onClick: () => {
          onOpenTab('my-research');
          onOpenBook(book, note.id);
        },
      })),
      12,
      'notes',
      () => {
        onOpenTab('my-research');
        onOpenBook(book, null);
      }
    ),
  });

  // Root -> items -> their notes. With a single item, the item itself
  // becomes the root (its name first) and branches straight to its notes.
  const collectionTree = (
    rootLabel: string,
    items: BookEntry[],
    emptyLabel: string
  ): TreeNode => {
    if (items.length === 1) return bookNode(items[0]);
    return {
      id: `root-${rootLabel}`,
      label: rootLabel,
      detail: String(items.length),
      onClick: () => onOpenTab('my-research'),
      children: items.length
        ? capChildren(items.map(bookNode), 8, 'more', () => onOpenTab('my-research'))
        : [{ id: `empty-${rootLabel}`, label: emptyLabel, onClick: () => onOpenTab('my-research') }],
    };
  };

  const osBranch = (label: string, os: 'windows' | 'linux'): TreeNode => {
    const mine = commands.filter((c) => c.os === os);
    const categories = Array.from(
      new Set(mine.map((c) => c.category.trim() || 'GENERAL'))
    ).sort();
    return {
      id: `os-${os}`,
      label,
      detail: String(mine.length),
      onClick: () => onOpenTab('commands'),
      children: mine.length
        ? categories.map((category) => ({
            id: `cat-${os}-${category}`,
            label: category,
            detail: String(
              mine.filter((c) => (c.category.trim() || 'GENERAL') === category).length
            ),
            onClick: () => onOpenTab('commands'),
            children: capChildren(
              mine
                .filter((c) => (c.category.trim() || 'GENERAL') === category)
                .map((cmd) => ({
                  id: `cmd-${cmd.id}`,
                  label: cmd.title || cmd.command,
                  onClick: () => onOpenTab('commands'),
                })),
              10,
              'commands',
              () => onOpenTab('commands')
            ),
          }))
        : [{ id: `empty-${os}`, label: 'No commands yet', onClick: () => onOpenTab('commands') }],
    };
  };

  const commandsTree: TreeNode = {
    id: 'root-Commands',
    label: 'Commands',
    detail: String(commands.length),
    onClick: () => onOpenTab('commands'),
    children: [osBranch('Windows', 'windows'), osBranch('Linux', 'linux')],
  };

  const booksWithNotes = books.filter((b) => b.notes.length > 0);

  const trees: Record<string, TreeNode> = {
    Books: collectionTree('Books', books, 'No books yet'),
    Commands: commandsTree,
    Users: {
      id: 'root-Users',
      label: 'Users',
      detail: String(userCount ?? users.length),
      onClick: () => onOpenTab('users'),
      children: users.length
        ? capChildren(
            users.map((user) => ({
              id: `user-${user.id}`,
              label: user.name,
              detail: `${user.noteCount} notes`,
              onClick: () => (onSelectUser ? onSelectUser(user.name) : onOpenTab('users')),
            })),
            12,
            'users',
            () => onOpenTab('users')
          )
        : [{ id: 'empty-Users', label: 'No users yet', onClick: () => onOpenTab('users') }],
    },
  };

  const stats = [
    { label: 'Books', value: books.length, icon: BookOpen },
    { label: 'Commands', value: commands.length, icon: Terminal },
    { label: 'Users', value: userCount ?? users.length, icon: Users },
  ];

  const insideCards: {
    id: VaultTabId;
    title: string;
    description: string;
    icon: React.ComponentType<{ className?: string }>;
  }[] = [
    {
      id: 'my-research',
      title: 'My Research',
      description: 'Books and the notes inside them, grouped by topic.',
      icon: BookOpen,
    },
    {
      id: 'commands',
      title: 'Commands',
      description: 'Windows and Linux commands, ready to copy.',
      icon: Terminal,
    },
    {
      id: 'tools',
      title: 'Tools',
      description: 'Encode, hash and decode JWTs, plus a scratchpad.',
      icon: Wrench,
    },
    {
      id: 'users',
      title: 'Users',
      description: 'Browse community operators — some keep their research private.',
      icon: Users,
    },
  ];

  return (
    <div id="vault-overview-content" className="bg-[#050507] pb-16 pt-16 sm:pt-20">
      <div className="mx-auto max-w-6xl space-y-16 px-6 sm:px-10">
        {/* 1. Your Vault at a glance */}
        <motion.section {...sectionAnim} aria-labelledby="glance-heading">
          <span className="font-mono-tech text-[11px] tracking-[0.12em] text-[#FF4D58]">
            OVERVIEW
          </span>
          <h2
            id="glance-heading"
            className="mt-2 font-display text-2xl font-semibold tracking-[-0.02em] text-[#F3F4F6] sm:text-3xl"
          >
            Your Vault at a glance
          </h2>

          <div onMouseLeave={() => setActiveTree(null)}>
            <div className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-3">
              {stats.map((stat, i) => {
                const Icon = stat.icon;
                const isActive = activeTree === stat.label;
                return (
                  <motion.div
                    key={stat.label}
                    role="button"
                    tabIndex={0}
                    aria-expanded={isActive}
                    aria-label={`${stat.label}: ${stat.value}. Hover to see the tree.`}
                    initial={prefersReduced ? { opacity: 0 } : { opacity: 0, y: 12 }}
                    whileInView={{ opacity: 1, y: 0 }}
                    viewport={{ once: true, amount: 0.3 }}
                    transition={{ duration: 0.4, delay: Math.min(i, 8) * 0.04, ease: [0.16, 1, 0.3, 1] }}
                    onMouseEnter={() => setActiveTree(stat.label)}
                    onFocus={() => setActiveTree(stat.label)}
                    onClick={() => setActiveTree(isActive ? null : stat.label)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        setActiveTree(isActive ? null : stat.label);
                      }
                    }}
                    className={cn(
                      'cursor-pointer rounded-2xl border bg-[#0D0E12] p-5 transition-colors duration-200 sm:p-6',
                      isActive
                        ? 'border-[#A78BFA]/50 shadow-[0_0_24px_rgba(167,139,250,0.16)]'
                        : 'border-white/10 hover:border-white/20'
                    )}
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-mono-tech text-[11px] tracking-[0.06em] text-[#9CA3B0]">
                        {stat.label.toUpperCase()}
                      </span>
                      <Icon className="h-4 w-4 text-[#A78BFA]" />
                    </div>
                    <div className="mt-3 font-display text-3xl font-semibold tabular-nums text-[#F3F4F6] sm:text-4xl">
                      <CountUpNumber target={stat.value} />
                    </div>
                  </motion.div>
                );
              })}
            </div>

            <AnimatePresence initial={false}>
              {activeTree && trees[activeTree] && (
                <motion.div
                  key={activeTree}
                  initial={{ opacity: 0, height: 0 }}
                  animate={{ opacity: 1, height: 'auto' }}
                  exit={{ opacity: 0, height: 0 }}
                  transition={{ duration: prefersReduced ? 0.15 : 0.35, ease: [0.23, 1, 0.32, 1] }}
                  className="overflow-hidden"
                >
                  <div className="mt-4 rounded-2xl border border-[#A78BFA]/25 bg-[#0A0F12]/85 px-2 py-3">
                    <StatTree root={trees[activeTree]} prefersReduced={Boolean(prefersReduced)} />
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        </motion.section>

        {/* 2. Jump back in */}
        <motion.section {...sectionAnim} aria-labelledby="jump-back-heading">
          <span className="font-mono-tech text-[11px] tracking-[0.12em] text-[#FF4D58]">
            RECENT ACTIVITY
          </span>
          <h2
            id="jump-back-heading"
            className="mt-2 font-display text-2xl font-semibold tracking-[-0.02em] text-[#F3F4F6] sm:text-3xl"
          >
            Jump back in
          </h2>

          {recentItems.length === 0 ? (
            <div className="mt-6 flex flex-col items-start justify-between gap-4 rounded-2xl border border-dashed border-white/12 bg-[#0D0E12]/70 p-6 sm:flex-row sm:items-center">
              <p className="text-sm text-[#9CA3B0]">
                Your vault is empty. Start by adding a book to My Research.
              </p>
              <button
                type="button"
                onClick={() => onOpenTab('my-research')}
                className="btn-tactile inline-flex items-center gap-2 rounded-full bg-[#F3F4F6] px-5 py-2.5 font-mono-tech text-xs font-semibold text-[#050507] hover:bg-white"
              >
                Add your first book
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
            </div>
          ) : (
            <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {recentItems.map((item, i) => (
                <motion.button
                  key={item.id}
                  type="button"
                  initial={prefersReduced ? { opacity: 0 } : { opacity: 0, y: 12 }}
                  whileInView={{ opacity: 1, y: 0 }}
                  viewport={{ once: true, amount: 0.3 }}
                  transition={{ duration: 0.4, delay: Math.min(i, 8) * 0.04, ease: [0.16, 1, 0.3, 1] }}
                  onClick={() => {
                    if (item.badge === 'BOOK') {
                      onOpenTab('my-research');
                      onOpenBook(item.book, null);
                    } else if (item.badge === 'NOTE') {
                      onOpenTab('my-research');
                      onOpenBook(item.book, item.noteId);
                    } else {
                      onOpenTab('commands');
                    }
                  }}
                  className="card-lift group flex flex-col justify-between rounded-2xl border border-white/10 bg-[#0D0E12] p-5 text-left"
                >
                  <div>
                    <span
                      className={cn(
                        'inline-block rounded-full border px-2.5 py-0.5 font-mono-tech text-[10px] tracking-[0.08em]',
                        item.badge === 'BOOK' || item.badge === 'NOTE'
                          ? 'border-[#A78BFA]/40 bg-[#A78BFA]/12 text-[#C4B5FD]'
                          : 'border-white/15 bg-white/[0.05] text-[#9CA3B0]'
                      )}
                    >
                      {item.badge}
                    </span>
                    <h3 className="mt-3 line-clamp-2 font-display text-base font-semibold text-[#F3F4F6] group-hover:text-white">
                      {item.title}
                    </h3>
                  </div>
                  <div className="mt-4 flex items-center justify-between font-mono-tech text-[11px] text-[#9CA3B0]">
                    <span>updated {item.updatedAt}</span>
                    <ArrowRight className="h-3.5 w-3.5 transition-transform duration-150 group-hover:translate-x-0.5 group-hover:text-[#FF4D58]" />
                  </div>
                </motion.button>
              ))}
            </div>
          )}
        </motion.section>

        {/* 3. What's inside */}
        <motion.section {...sectionAnim} aria-labelledby="inside-heading">
          <span className="font-mono-tech text-[11px] tracking-[0.12em] text-[#FF4D58]">
            SECTIONS
          </span>
          <h2
            id="inside-heading"
            className="mt-2 font-display text-2xl font-semibold tracking-[-0.02em] text-[#F3F4F6] sm:text-3xl"
          >
            What&apos;s inside
          </h2>

          <div className="mt-6 grid gap-4 md:grid-cols-3">
            {insideCards.map((card, i) => {
              const Icon = card.icon;
              return (
                <motion.button
                  key={card.id}
                  type="button"
                  initial={prefersReduced ? { opacity: 0 } : { opacity: 0, y: 12 }}
                  whileInView={{ opacity: 1, y: 0 }}
                  viewport={{ once: true, amount: 0.3 }}
                  transition={{ duration: 0.4, delay: Math.min(i, 8) * 0.04, ease: [0.16, 1, 0.3, 1] }}
                  onClick={() => onOpenTab(card.id)}
                  className="card-lift group flex flex-col justify-between rounded-2xl border border-white/10 bg-[#0D0E12] p-6 text-left"
                >
                  <div>
                    <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-[#A78BFA]/35 bg-[#A78BFA]/10 text-[#A78BFA]">
                      <Icon className="h-5 w-5" />
                    </div>
                    <h3 className="mt-4 font-display text-lg font-semibold text-[#F3F4F6]">
                      {card.title}
                    </h3>
                    <p className="mt-1.5 text-sm leading-relaxed text-[#9CA3B0]">
                      {card.description}
                    </p>
                  </div>
                  <div className="mt-5 inline-flex items-center gap-1.5 font-mono-tech text-[11px] text-[#A78BFA]">
                    <span>OPEN {card.title.toUpperCase()}</span>
                    <ArrowRight className="h-3.5 w-3.5 transition-transform duration-150 group-hover:translate-x-1" />
                  </div>
                </motion.button>
              );
            })}
          </div>
        </motion.section>

        {/* 4. Research recommendations (rotate daily) */}
        <motion.section {...sectionAnim} aria-labelledby="recommendations-heading">
          <span className="flex items-center gap-2 font-mono-tech text-[11px] tracking-[0.12em] text-[#FF4D58]">
            <Compass className="h-3.5 w-3.5" aria-hidden="true" />
            RECOMMENDED FOR RESEARCH
          </span>
          <h2
            id="recommendations-heading"
            className="mt-2 font-display text-2xl font-semibold tracking-[-0.02em] text-[#F3F4F6] sm:text-3xl"
          >
            Where to research next
          </h2>
          <p className="mt-2 max-w-2xl text-sm leading-relaxed text-[#9CA3B0]">
            Trusted places to practise cyber security and ethical hacking on legal
            targets. Three picks rotate in every day.
          </p>

          <div className="mt-6 grid gap-4 md:grid-cols-3">
            {getDailyRecommendations().map((rec, i) => (
              <motion.a
                key={rec.name}
                href={rec.url}
                target="_blank"
                rel="noopener noreferrer"
                initial={prefersReduced ? { opacity: 0 } : { opacity: 0, y: 12 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true, amount: 0.3 }}
                transition={{ duration: 0.4, delay: Math.min(i, 8) * 0.04, ease: [0.16, 1, 0.3, 1] }}
                className="card-lift group flex flex-col justify-between rounded-2xl border border-white/10 bg-[#0D0E12] p-6"
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-block rounded-full border border-[#E11D2E]/40 bg-[#E11D2E]/15 px-2.5 py-0.5 font-mono-tech text-[10px] tracking-[0.08em] text-[#FF4D58]">
                      {rec.category}
                    </span>
                    <span className="font-mono-tech text-[10px] text-[#9CA3B0]">
                      {rec.level}
                    </span>
                  </div>
                  <h3 className="mt-4 font-display text-lg font-semibold text-[#F3F4F6] group-hover:text-white">
                    {rec.name}
                  </h3>
                  <p className="mt-1.5 text-sm leading-relaxed text-[#9CA3B0]">
                    {rec.description}
                  </p>
                </div>
                <span className="mt-5 inline-flex items-center gap-1.5 font-mono-tech text-[11px] text-[#A78BFA]">
                  VISIT SITE
                  <ExternalLink className="h-3.5 w-3.5 transition-transform duration-150 group-hover:translate-x-0.5 group-hover:-translate-y-0.5" />
                </span>
              </motion.a>
            ))}
          </div>
        </motion.section>

        {/* 5. Security tip of the day */}
        <motion.section {...sectionAnim} aria-labelledby="tip-heading">
          <div className="rounded-2xl border border-[#E11D2E]/30 bg-[#0D0E12] p-6 sm:p-8">
            <div className="flex items-center gap-2.5 font-mono-tech text-[11px] tracking-[0.12em] text-[#FF4D58]">
              <ShieldCheck className="h-4 w-4" />
              <h2 id="tip-heading">SECURITY TIP OF THE DAY</h2>
            </div>
            <p className="mt-3 font-display text-lg font-medium leading-relaxed text-[#F3F4F6] sm:text-xl">
              {tipOfDay}
            </p>
          </div>
        </motion.section>

        {/* 6. Footer */}
        <footer className="border-t border-white/[0.08] pt-8">
          <p className="font-mono-tech text-xs tracking-[0.08em] text-[#9CA3B0]">
            Cyber Vault // Personal Security Research &amp; Notes
          </p>
        </footer>
      </div>
    </div>
  );
}
