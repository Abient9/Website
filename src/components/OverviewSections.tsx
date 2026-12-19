import { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion, useInView, useReducedMotion } from 'motion/react';
import { playNodeHover } from '@/lib/sfx';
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
  /** When set on a root child, that branch gets its own side-by-side
   *  column instead of stacking in the single vertical column. */
  column?: number;
}

interface PlacedNode {
  node: TreeNode;
  depth: number;
  x: number;
  y: number;
  index: number;
  parent?: PlacedNode;
}

const TREE_WIDTH = 1060;
const TREE_ROW = 48;
const NODE_WIDTHS = [460, 560, 560, 520];
const DEPTH_X = [150, 230, 310, 390];

/** Tree roots: root on top, trunk running down, organic root branches
 *  stepping sideways into each node. When root children carry a
 *  `column`, each such branch is laid out in its own side-by-side
 *  column (used by Books, one column per research section) so books
 *  from different sections never share a column. */
function layoutTree(root: TreeNode): { placed: PlacedNode[]; width: number; height: number } {
  const placed: PlacedNode[] = [];
  let index = 0;
  const columns = (root.children ?? []).filter((c) => c.column !== undefined);
  if (columns.length > 0) {
    const COLUMN_WIDTH = 780;
    const rootPlaced: PlacedNode = {
      node: root, depth: 0, x: DEPTH_X[0], y: 40, index: index++, parent: undefined,
    };
    placed.push(rootPlaced);
    let maxRows = 0;
    for (const section of columns) {
      const baseX = 150 + (section.column as number) * COLUMN_WIDTH;
      let row = 2; // first column row sits below the root
      const placeInColumn = (node: TreeNode, depth: number, parent: PlacedNode) => {
        const me: PlacedNode = {
          node,
          depth,
          x: baseX + (depth - 1) * 70,
          y: 40 + row * TREE_ROW,
          index: index++,
          parent,
        };
        row += 1;
        placed.push(me);
        (node.children ?? []).forEach((kid) => placeInColumn(kid, depth + 1, me));
      };
      placeInColumn(section, 1, rootPlaced);
      maxRows = Math.max(maxRows, row);
    }
    const columnCount = Math.max(...columns.map((c) => c.column as number)) + 1;
    return {
      placed,
      width: 110 + columnCount * COLUMN_WIDTH,
      height: 64 + maxRows * TREE_ROW,
    };
  }
  let row = 0;
  const place = (node: TreeNode, depth: number, parent?: PlacedNode) => {
    const me: PlacedNode = {
      node,
      depth,
      x: DEPTH_X[Math.min(depth, 3)],
      y: 40 + row * TREE_ROW,
      index: row,
      parent,
    };
    row += 1;
    placed.push(me);
    (node.children ?? []).forEach((kid) => place(kid, depth + 1, me));
  };
  place(root, 0);
  return { placed, width: TREE_WIDTH, height: 64 + row * TREE_ROW };
}

function branchPath(parent: PlacedNode, child: PlacedNode): string {
  const trunkX = parent.x + 30;
  const startY = parent.y + 18;
  const endX = child.x - 8;
  const endY = child.y;
  const drop = Math.max(endY - startY, 24);
  const sway = (child.index % 2 === 0 ? 1 : -1) * Math.min(16, drop * 0.16);
  return [
    `M ${trunkX} ${startY}`,
    `C ${trunkX + sway} ${startY + drop * 0.38},`,
    `${endX - 64} ${endY - drop * 0.34},`,
    `${endX} ${endY}`,
  ].join(' ');
}

function StatTree({ root, prefersReduced }: { root: TreeNode; prefersReduced: boolean }) {
  const { placed, width, height } = useMemo(() => layoutTree(root), [root]);
  const viewportRef = useRef<HTMLDivElement>(null);
  const [view, setView] = useState({ x: 0, y: 0, k: 1 });
  const [viewportHeight, setViewportHeight] = useState(300);
  const dragRef = useRef<{ startX: number; startY: number; viewX: number; viewY: number; moved: boolean; captured: boolean } | null>(null);

  const fitView = () => {
    const el = viewportRef.current;
    if (!el) return;
    const k = Math.min(1, (el.clientWidth - 24) / width, 432 / height);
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
    // No pointer capture yet: capturing here would retarget the click
    // to the container and node buttons would never receive it.
    dragRef.current = {
      startX: e.clientX,
      startY: e.clientY,
      viewX: view.x,
      viewY: view.y,
      moved: false,
      captured: false,
    };
  };
  const onPointerMove = (e: React.PointerEvent) => {
    const drag = dragRef.current;
    if (!drag) return;
    const dx = e.clientX - drag.startX;
    const dy = e.clientY - drag.startY;
    if (Math.abs(dx) + Math.abs(dy) > 4) drag.moved = true;
    if (drag.moved) {
      if (!drag.captured) {
        drag.captured = true;
        (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
      }
      setView((v) => ({ ...v, x: drag.viewX + dx, y: drag.viewY + dy }));
    }
  };
  const endDrag = () => {
    // Keep `moved` readable for the click that follows pointerup.
    setTimeout(() => (dragRef.current = null), 0);
  };

  const zoomButton =
    'btn-tactile flex h-8 w-8 items-center justify-center rounded-lg border border-accent/15 bg-void/90 text-ink backdrop-blur transition-colors hover:border-accent/70 hover:text-ink';

  return (
    <div
      ref={viewportRef}
      role="application"
      aria-label="Tree map. Drag to move, scroll to zoom."
      className="relative cursor-grab select-none overflow-hidden rounded-xl active:cursor-grabbing"
      style={{
        height: viewportHeight,
        touchAction: 'none',
        userSelect: 'none',
        WebkitUserSelect: 'none',
        backgroundImage:
          'radial-gradient(color-mix(in srgb, var(--color-accent) 13%, transparent) 1px, transparent 1.4px), radial-gradient(ellipse 55% 40% at 32% 0%, color-mix(in srgb, var(--color-accent-soft) 16%, transparent), transparent 70%), radial-gradient(ellipse 45% 55% at 78% 100%, color-mix(in srgb, var(--color-accent-deep) 10%, transparent), transparent 70%)',
        backgroundSize: '26px 26px, 100% 100%, 100% 100%',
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
              <stop offset="0%" stopColor="var(--color-accent-soft)" />
              <stop offset="55%" stopColor="var(--color-accent-deep)" />
              <stop offset="100%" stopColor="var(--color-accent)" />
            </linearGradient>
          </defs>
          {placed
            .filter((p) => p.parent)
            .map((p) => {
              const d = branchPath(p.parent as PlacedNode, p);
              const delay = prefersReduced ? 0 : p.index * 0.11;
              return (
                <g key={`branch-${p.node.id}`}>
                  <motion.path
                    d={d}
                    fill="none"
                    stroke="color-mix(in srgb, var(--color-accent) 20%, transparent)"
                    strokeWidth={p.depth <= 1 ? 11 : 8}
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
                    strokeWidth={p.depth <= 1 ? 5.5 : p.depth === 2 ? 3.6 : 2.6}
                    strokeLinecap="round"
                    style={{ filter: 'drop-shadow(0 0 6px color-mix(in srgb, var(--color-accent) 55%, transparent))' }}
                    initial={prefersReduced ? { opacity: 0 } : { pathLength: 0, opacity: 0 }}
                    animate={{ pathLength: 1, opacity: 1 }}
                    transition={{ duration: prefersReduced ? 0.15 : 0.6, delay, ease: 'easeInOut' }}
                  />
                  {!prefersReduced && (
                    <circle
                      r="3.2"
                      fill="var(--color-ink)"
                      opacity="0"
                      style={{ filter: 'drop-shadow(0 0 8px color-mix(in srgb, var(--color-ink) 95%, transparent))' }}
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
                  {/* Data pulses keep flowing root -> node, BL00D.MONEY style */}
                  {!prefersReduced && (
                    <circle
                      r="2.4"
                      fill="var(--color-ink)"
                      opacity="0"
                      style={{ filter: 'drop-shadow(0 0 7px color-mix(in srgb, var(--color-accent) 95%, transparent))' }}
                    >
                      <animateMotion
                        dur={`${2.6 + (p.index % 5) * 0.5}s`}
                        begin={`${delay + 1.1 + (p.index % 7) * 0.35}s`}
                        repeatCount="indefinite"
                        path={d}
                      />
                      <animate
                        attributeName="opacity"
                        values="0;0.9;0.9;0"
                        keyTimes="0;0.12;0.85;1"
                        dur={`${2.6 + (p.index % 5) * 0.5}s`}
                        begin={`${delay + 1.1 + (p.index % 7) * 0.35}s`}
                        repeatCount="indefinite"
                      />
                    </circle>
                  )}
                  <motion.circle
                    cx={p.x - 8}
                    cy={p.y}
                    r="3.2"
                    fill="var(--color-accent)"
                    style={{ filter: 'drop-shadow(0 0 6px color-mix(in srgb, var(--color-accent) 90%, transparent))' }}
                    initial={{ opacity: 0, scale: 0 }}
                    animate={{ opacity: 1, scale: 1 }}
                    transition={{ delay: delay + (prefersReduced ? 0 : 0.45), duration: 0.22 }}
                  />
                </g>
              );
            })}
        </svg>
        {placed.map((p) => {
          return (
            <motion.button
              key={p.node.id}
              type="button"
              title={p.node.label}
              onPointerEnter={() => playNodeHover(p.depth)}
              onClick={p.node.onClick}
              initial={prefersReduced ? { opacity: 0 } : { opacity: 0, x: -14 }}
              animate={{ opacity: 1, x: 0 }}
              transition={{
                duration: 0.36,
                delay: prefersReduced ? 0 : p.index * 0.11 + (p.depth === 0 ? 0 : 0.3),
                ease: [0.23, 1, 0.32, 1],
              }}
              className={cn(
                'group absolute flex items-center gap-2 border px-4 py-2.5 text-left transition-colors duration-150',
                p.depth === 0
                  ? 'border-accent/70 bg-gradient-to-r from-panel-4 to-surface-2 shadow-[0_0_28px_color-mix(in_srgb,var(--color-accent-soft)_30%,transparent)] hover:border-ink hover:from-ink hover:to-ink'
                  : 'border-accent-mid/35 bg-surface/94 shadow-[0_6px_20px_rgba(0,0,0,0.45)] hover:border-ink hover:bg-ink hover:shadow-[0_0_22px_color-mix(in_srgb,var(--color-ink)_35%,transparent)]'
              )}
              style={{
                left: p.x,
                top: p.y,
                width: NODE_WIDTHS[Math.min(p.depth, 3)],
                marginTop: -22,
                borderRadius: '999px 999px 999px 10px',
              }}
            >
              <span
                aria-hidden="true"
                className={cn(
                  'h-1.5 w-1.5 shrink-0 rotate-45 transition-colors group-hover:bg-void group-hover:shadow-none',
                  p.depth === 0
                    ? 'bg-accent shadow-[0_0_9px_color-mix(in_srgb,var(--color-accent)_95%,transparent)]'
                    : 'bg-accent shadow-[0_0_7px_color-mix(in_srgb,var(--color-accent)_80%,transparent)]'
                )}
              />
              <span
                className={cn(
                  'min-w-0 flex-1 truncate',
                  p.depth === 0
                    ? 'font-display text-[15px] font-semibold text-ink transition-colors group-hover:text-void'
                    : 'text-[13px] font-medium text-ink transition-colors group-hover:text-void'
                )}
              >
                {p.node.label}
              </span>
              {p.node.detail && (
                <span className="shrink-0 font-mono-tech text-[10px] uppercase tracking-[0.14em] text-muted transition-colors group-hover:text-void">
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

  // Books tree: one side-by-side column per research section, so a
  // Cyber Sec Research book never shares a column with a Courses book.
  const bookSections: { section: BookEntry['section']; label: string }[] = [
    { section: 'cybersec', label: 'Cyber Sec Research' },
    { section: 'ethical-hacking', label: 'Ethical Hacking' },
    { section: 'courses', label: 'Courses' },
  ];
  const booksTree: TreeNode = {
    id: 'root-Books',
    label: 'Books',
    detail: String(books.length),
    onClick: () => onOpenTab('my-research'),
    children: books.length
      ? bookSections
          .map(({ section, label }) => ({
            section,
            label,
            items: books.filter((b) => b.section === section),
          }))
          .filter(({ items }) => items.length > 0)
          .map(({ section, label, items }, column) => ({
            id: `section-${section}`,
            label,
            detail: String(items.length),
            column,
            onClick: () => onOpenTab('my-research'),
            children: capChildren(items.map(bookNode), 8, 'more', () =>
              onOpenTab('my-research')
            ),
          }))
      : [
          {
            id: 'empty-Books',
            label: 'No books yet',
            onClick: () => onOpenTab('my-research'),
          },
        ],
  };

  const trees: Record<string, TreeNode> = {
    Books: booksTree,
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
    <div id="vault-overview-content" className="bg-void pb-16 pt-16 sm:pt-20">
      <div className="mx-auto max-w-6xl space-y-16 px-6 sm:px-10">
        {/* 1. Your Vault at a glance */}
        <motion.section {...sectionAnim} aria-labelledby="glance-heading">
          <span className="font-mono-tech text-[11px] tracking-[0.12em] text-accent">
            OVERVIEW
          </span>
          <h2
            id="glance-heading"
            className="mt-2 font-display text-2xl font-semibold tracking-[-0.02em] text-ink sm:text-3xl"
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
                      'cursor-pointer rounded-2xl border bg-void p-5 transition-colors duration-200 sm:p-6',
                      isActive
                        ? 'border-accent/50 shadow-[0_0_24px_color-mix(in_srgb,var(--color-accent)_16%,transparent)]'
                        : 'border-accent/10 hover:border-accent/20'
                    )}
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-mono-tech text-[11px] tracking-[0.06em] text-muted">
                        {stat.label.toUpperCase()}
                      </span>
                      <Icon className="h-4 w-4 text-accent" />
                    </div>
                    <div className="mt-3 font-display text-3xl font-semibold tabular-nums text-ink sm:text-4xl">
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
                  <div className="mt-4 rounded-2xl border border-accent-mid/35 bg-void-deep/85 px-2 py-3">
                    <StatTree root={trees[activeTree]} prefersReduced={Boolean(prefersReduced)} />
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        </motion.section>

        {/* 2. Jump back in */}
        <motion.section {...sectionAnim} aria-labelledby="jump-back-heading">
          <span className="font-mono-tech text-[11px] tracking-[0.12em] text-accent">
            RECENT ACTIVITY
          </span>
          <h2
            id="jump-back-heading"
            className="mt-2 font-display text-2xl font-semibold tracking-[-0.02em] text-ink sm:text-3xl"
          >
            Jump back in
          </h2>

          {recentItems.length === 0 ? (
            <div className="mt-6 flex flex-col items-start justify-between gap-4 rounded-2xl border border-dashed border-white/12 bg-void/70 p-6 sm:flex-row sm:items-center">
              <p className="text-sm text-muted">
                Your vault is empty. Start by adding a book to My Research.
              </p>
              <button
                type="button"
                onClick={() => onOpenTab('my-research')}
                className="btn-tactile inline-flex items-center gap-2 rounded-full bg-ink px-5 py-2.5 font-mono-tech text-xs font-semibold text-void hover:bg-white"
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
                  className="card-lift group flex flex-col justify-between rounded-2xl border border-accent/10 bg-void p-5 text-left"
                >
                  <div>
                    <span
                      className={cn(
                        'inline-block rounded-full border px-2.5 py-0.5 font-mono-tech text-[10px] tracking-[0.08em]',
                        item.badge === 'BOOK' || item.badge === 'NOTE'
                          ? 'border-accent/40 bg-accent/12 text-ink'
                          : 'border-accent/15 bg-white/[0.05] text-muted'
                      )}
                    >
                      {item.badge}
                    </span>
                    <h3 className="mt-3 line-clamp-2 font-display text-base font-semibold text-ink group-hover:text-ink">
                      {item.title}
                    </h3>
                  </div>
                  <div className="mt-4 flex items-center justify-between font-mono-tech text-[11px] text-muted">
                    <span>updated {item.updatedAt}</span>
                    <ArrowRight className="h-3.5 w-3.5 transition-transform duration-150 group-hover:translate-x-0.5 group-hover:text-accent" />
                  </div>
                </motion.button>
              ))}
            </div>
          )}
        </motion.section>

        {/* 3. What's inside */}
        <motion.section {...sectionAnim} aria-labelledby="inside-heading">
          <span className="font-mono-tech text-[11px] tracking-[0.12em] text-accent">
            SECTIONS
          </span>
          <h2
            id="inside-heading"
            className="mt-2 font-display text-2xl font-semibold tracking-[-0.02em] text-ink sm:text-3xl"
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
                  className="card-lift group flex flex-col justify-between rounded-2xl border border-accent/10 bg-void p-6 text-left"
                >
                  <div>
                    <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-accent/35 bg-accent/10 text-accent">
                      <Icon className="h-5 w-5" />
                    </div>
                    <h3 className="mt-4 font-display text-lg font-semibold text-ink">
                      {card.title}
                    </h3>
                    <p className="mt-1.5 text-sm leading-relaxed text-muted">
                      {card.description}
                    </p>
                  </div>
                  <div className="mt-5 inline-flex items-center gap-1.5 font-mono-tech text-[11px] text-accent">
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
          <span className="flex items-center gap-2 font-mono-tech text-[11px] tracking-[0.12em] text-accent">
            <Compass className="h-3.5 w-3.5" aria-hidden="true" />
            RECOMMENDED FOR RESEARCH
          </span>
          <h2
            id="recommendations-heading"
            className="mt-2 font-display text-2xl font-semibold tracking-[-0.02em] text-ink sm:text-3xl"
          >
            Where to research next
          </h2>
          <p className="mt-2 max-w-2xl text-sm leading-relaxed text-muted">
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
                className="card-lift group flex flex-col justify-between rounded-2xl border border-accent/10 bg-void p-6"
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-block rounded-full border border-accent/40 bg-accent/15 px-2.5 py-0.5 font-mono-tech text-[10px] tracking-[0.08em] text-accent">
                      {rec.category}
                    </span>
                    <span className="font-mono-tech text-[10px] text-muted">
                      {rec.level}
                    </span>
                  </div>
                  <h3 className="mt-4 font-display text-lg font-semibold text-ink group-hover:text-ink">
                    {rec.name}
                  </h3>
                  <p className="mt-1.5 text-sm leading-relaxed text-muted">
                    {rec.description}
                  </p>
                </div>
                <span className="mt-5 inline-flex items-center gap-1.5 font-mono-tech text-[11px] text-accent">
                  VISIT SITE
                  <ExternalLink className="h-3.5 w-3.5 transition-transform duration-150 group-hover:translate-x-0.5 group-hover:-translate-y-0.5" />
                </span>
              </motion.a>
            ))}
          </div>
        </motion.section>

        {/* 5. Security tip of the day */}
        <motion.section {...sectionAnim} aria-labelledby="tip-heading">
          <div className="rounded-2xl border border-accent/30 bg-void p-6 sm:p-8">
            <div className="flex items-center gap-2.5 font-mono-tech text-[11px] tracking-[0.12em] text-accent">
              <ShieldCheck className="h-4 w-4" />
              <h2 id="tip-heading">SECURITY TIP OF THE DAY</h2>
            </div>
            <p className="mt-3 font-display text-lg font-medium leading-relaxed text-ink sm:text-xl">
              {tipOfDay}
            </p>
          </div>
        </motion.section>

        {/* 6. Footer */}
        <footer className="border-t border-white/[0.08] pt-8">
          <p className="font-mono-tech text-xs tracking-[0.08em] text-muted">
            Cyber Vault // Personal Security Research &amp; Notes
          </p>
        </footer>
      </div>
    </div>
  );
}
