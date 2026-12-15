import { useEffect, useMemo, useRef, useState } from 'react';
import { motion, useInView, useReducedMotion } from 'motion/react';
import {
  ArrowRight,
  BookOpen,
  Compass,
  ExternalLink,
  FileText,
  GraduationCap,
  Monitor,
  ShieldCheck,
  Terminal,
  Wrench,
  Users,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import type { VaultTabId } from '@/components/Navbar';
import type { BookEntry, CommandEntry } from '@/data/vaultData';

interface OverviewSectionsProps {
  books: BookEntry[];
  commands: CommandEntry[];
  userCount?: number;
  onOpenTab: (tab: VaultTabId) => void;
  onOpenBook: (book: BookEntry, expandedNoteId?: string | null) => void;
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
      badge: 'BOOK' | 'COURSE';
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

export function OverviewSections({
  books,
  commands,
  userCount,
  onOpenTab,
  onOpenBook,
}: OverviewSectionsProps) {
  const prefersReduced = useReducedMotion();

  const totalBooks = books.filter((b) => b.section !== 'courses').length;
  const totalCourses = books.filter((b) => b.section === 'courses').length;
  const totalNotes = useMemo(
    () => books.reduce((sum, b) => sum + b.notes.length, 0),
    [books]
  );
  const windowsCount = useMemo(
    () => commands.filter((c) => c.os === 'windows').length,
    [commands]
  );
  const linuxCount = useMemo(
    () => commands.filter((c) => c.os === 'linux').length,
    [commands]
  );

  const recentItems = useMemo<RecentItem[]>(() => {
    const items: RecentItem[] = [];
    for (const book of books) {
      items.push({
        id: `book-${book.id}`,
        badge: book.section === 'courses' ? 'COURSE' : 'BOOK',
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

  const stats = [
    { label: 'Books', value: totalBooks, icon: BookOpen },
    { label: 'Courses', value: totalCourses, icon: GraduationCap },
    { label: 'Notes', value: totalNotes, icon: FileText },
    { label: 'Windows Commands', value: windowsCount, icon: Monitor },
    { label: 'Linux Commands', value: linuxCount, icon: Terminal },
    { label: 'Users', value: userCount ?? 0, icon: Users },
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
      id: 'courses',
      title: 'Courses',
      description: 'Courses you are taking, with your notes inside each one.',
      icon: GraduationCap,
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

          <div className="mt-6 grid grid-cols-2 gap-4 md:grid-cols-3 xl:grid-cols-6">
            {stats.map((stat, i) => {
              const Icon = stat.icon;
              return (
                <motion.div
                  key={stat.label}
                  initial={prefersReduced ? { opacity: 0 } : { opacity: 0, y: 12 }}
                  whileInView={{ opacity: 1, y: 0 }}
                  viewport={{ once: true, amount: 0.3 }}
                  transition={{ duration: 0.4, delay: Math.min(i, 8) * 0.04, ease: [0.16, 1, 0.3, 1] }}
                  className="rounded-2xl border border-white/10 bg-[#0D0E12] p-5 sm:p-6"
                >
                  <div className="flex items-center justify-between">
                    <span className="font-mono-tech text-[11px] tracking-[0.06em] text-[#9CA3B0]">
                      {stat.label.toUpperCase()}
                    </span>
                    <Icon className="h-4 w-4 text-[#FF4D58]" />
                  </div>
                  <div className="mt-3 font-display text-3xl font-semibold tabular-nums text-[#F3F4F6] sm:text-4xl">
                    <CountUpNumber target={stat.value} />
                  </div>
                </motion.div>
              );
            })}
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
                    if (item.badge === 'BOOK' || item.badge === 'COURSE') {
                      onOpenTab(item.book.section === 'courses' ? 'courses' : 'my-research');
                      onOpenBook(item.book, null);
                    } else if (item.badge === 'NOTE') {
                      onOpenTab(item.book.section === 'courses' ? 'courses' : 'my-research');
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
                        item.badge === 'BOOK' || item.badge === 'COURSE' || item.badge === 'NOTE'
                          ? 'border-[#E11D2E]/40 bg-[#E11D2E]/15 text-[#FF4D58]'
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
                    <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-[#E11D2E]/35 bg-[#E11D2E]/12 text-[#FF4D58]">
                      <Icon className="h-5 w-5" />
                    </div>
                    <h3 className="mt-4 font-display text-lg font-semibold text-[#F3F4F6]">
                      {card.title}
                    </h3>
                    <p className="mt-1.5 text-sm leading-relaxed text-[#9CA3B0]">
                      {card.description}
                    </p>
                  </div>
                  <div className="mt-5 inline-flex items-center gap-1.5 font-mono-tech text-[11px] text-[#FF4D58]">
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
                <span className="mt-5 inline-flex items-center gap-1.5 font-mono-tech text-[11px] text-[#FF4D58]">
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
