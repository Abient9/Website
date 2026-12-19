import { useEffect, useRef, useState } from 'react';
import { motion, useReducedMotion, useScroll, useTransform } from 'motion/react';
import { ArrowUpRight, ChevronDown } from 'lucide-react';
import type { VaultTabId } from '@/components/Navbar';
import { TextScramble } from '@/components/motion-primitives/text-scramble';

const TERMINAL_PHRASES = [
  '> scanning ports...',
  '> checking headers...',
  '> decrypting notes...',
];

function TerminalTicker() {
  const prefersReduced = useReducedMotion();
  const [phraseIdx, setPhraseIdx] = useState(0);
  const [charCount, setCharCount] = useState(prefersReduced ? TERMINAL_PHRASES[0].length : 0);

  useEffect(() => {
    if (prefersReduced) return;
    const phrase = TERMINAL_PHRASES[phraseIdx];

    if (charCount < phrase.length) {
      const t = window.setTimeout(() => setCharCount((c) => c + 1), 45);
      return () => window.clearTimeout(t);
    }

    const pause = window.setTimeout(() => {
      setPhraseIdx((i) => (i + 1) % TERMINAL_PHRASES.length);
      setCharCount(0);
    }, 1500);
    return () => window.clearTimeout(pause);
  }, [phraseIdx, charCount, prefersReduced]);

  const current = TERMINAL_PHRASES[phraseIdx].slice(0, charCount);

  return (
    <p className="mt-5 flex h-10 w-[260px] max-w-full items-center overflow-hidden whitespace-nowrap rounded-lg border border-accent/10 bg-void/70 px-3.5 font-mono-tech text-xs text-muted">
      <span className="text-accent">{current.slice(0, 1)}</span>
      <span>{current.slice(1)}</span>
      {!prefersReduced && (
        <span className="ml-0.5 inline-block h-3.5 w-1.5 animate-pulse bg-accent align-middle" />
      )}
    </p>
  );
}

interface HeroVideoBannerProps {
  onOpenTab: (tab: VaultTabId) => void;
}

// Hero video loading — built so download managers (IDM) can NEVER grab
// it. IDM intercepted the direct .mp4, then the fetch for the renamed
// .bin (it sniffs the MP4 header / video content and pops its download
// dialog, which also left the hero static on the poster). So the video
// ships as 12 small XOR-obfuscated text parts
// (public/video/hero-part-00.txt … hero-part-11.txt): no .mp4/.bin URL
// is ever requested, no part contains a recognisable video header, and
// there is deliberately NO direct-URL fallback. The parts are fetched,
// decoded in memory, reassembled into a Blob and played from an object
// URL. (This is anti-sniffing, not encryption — the key is right here.)
//
// Stuck-video fix: the old loader used Promise.all with no timeout, so
// one hung part request left the poster frozen until a manual refresh,
// and every remount (login, tab switch) refetched all 12 parts. Now
// each attempt times out and retries, and the finished blob URL is
// cached for the whole session so remounts play instantly.
let cachedHeroUrl: string | null = null;
let heroLoadPromise: Promise<string> | null = null;

async function fetchHeroBlob(signal: AbortSignal): Promise<Blob> {
  const PARTS = 12;
  const KEY = [0xa7, 0x3c, 0x91, 0x5e];
  const buffers = await Promise.all(
    Array.from({ length: PARTS }, async (_, i) => {
      const res = await fetch(
        `/video/hero-part-${String(i).padStart(2, '0')}.txt?v=2`,
        { signal }
      );
      if (!res.ok) throw new Error(`Hero part ${i} failed: ${res.status}`);
      const buffer = await res.arrayBuffer();
      // Parts ship as base64 text; older cached builds expected raw
      // bytes. Detect ASCII base64 so any cache mix still decodes.
      const head = new Uint8Array(buffer.slice(0, 64));
      const isBase64 = head.every(
        (b) =>
          (b >= 65 && b <= 90) || // A-Z
          (b >= 97 && b <= 122) || // a-z
          (b >= 48 && b <= 57) || // 0-9
          b === 43 || b === 47 || b === 61 || b === 10 || b === 13
      );
      if (!isBase64) return buffer;
      const binary = atob(new TextDecoder().decode(buffer).trim());
      const bytes = new Uint8Array(binary.length);
      for (let j = 0; j < binary.length; j++) bytes[j] = binary.charCodeAt(j);
      return bytes.buffer;
    })
  );
  let offset = 0;
  const decoded = buffers.map((buf) => {
    const bytes = new Uint8Array(buf);
    for (let j = 0; j < bytes.length; j++) {
      bytes[j] ^= KEY[(offset + j) & 3];
    }
    offset += bytes.length;
    return bytes;
  });
  return new Blob(decoded as BlobPart[], { type: 'video/mp4' });
}

function loadHeroVideo(force = false): Promise<string> {
  if (force) {
    cachedHeroUrl = null;
    heroLoadPromise = null;
  }
  if (cachedHeroUrl) return Promise.resolve(cachedHeroUrl);
  if (heroLoadPromise) return heroLoadPromise;

  heroLoadPromise = (async () => {
    let lastError: unknown = null;
    for (let attempt = 0; attempt < 3; attempt++) {
      const controller = new AbortController();
      const timer = window.setTimeout(() => controller.abort(), 15000);
      try {
        const blob = await fetchHeroBlob(controller.signal);
        cachedHeroUrl = URL.createObjectURL(blob);
        return cachedHeroUrl;
      } catch (err) {
        lastError = err;
        if (attempt < 2) {
          await new Promise((r) => setTimeout(r, 800 * (attempt + 1)));
        }
      } finally {
        window.clearTimeout(timer);
      }
    }
    // Let the next mount try again instead of caching the failure.
    heroLoadPromise = null;
    throw lastError ?? new Error('Hero video failed to load');
  })();

  return heroLoadPromise;
}

// Buttons never move themselves under the pointer (taste: no magnetic
// button; impeccable: hover moves a child, not the element). The old
// MagneticButton slid the whole button toward the cursor, so the target
// moved while being clicked — replaced with a plain press scale + the
// shimmer/arrow child motion that was already there.
function HeroButton({
  children,
  onClick,
  className,
}: {
  children: React.ReactNode;
  onClick: () => void;
  className: string;
}) {
  const prefersReduced = useReducedMotion();
  return (
    <motion.button
      type="button"
      onClick={onClick}
      whileTap={prefersReduced ? undefined : { scale: 0.97 }}
      className={className}
    >
      {children}
    </motion.button>
  );
}

export function HeroVideoBanner({ onOpenTab }: HeroVideoBannerProps) {
  const heroRef = useRef<HTMLElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const prefersReduced = useReducedMotion();

  const [videoSrc, setVideoSrc] = useState<string | null>(cachedHeroUrl);
  const reloadsRef = useRef(0);

  useEffect(() => {
    let cancelled = false;
    loadHeroVideo()
      .then((url) => {
        if (!cancelled) setVideoSrc(url);
      })
      .catch(() => {
        /* Poster remains visible; a later mount retries the load. */
      });
    return () => {
      cancelled = true;
    };
  }, []);

  // Kick playback off whenever the source lands, the tab becomes visible
  // again, or the browser reports the video stalled/waiting/paused.
  // Autoplay is muted, so play() is allowed; failures are retried by the
  // watchdog below instead of leaving a frozen poster.
  useEffect(() => {
    const video = videoRef.current;
    if (!video || !videoSrc) return;

    const ensurePlaying = () => {
      if (document.visibilityState !== 'visible') return;
      if (video.paused || video.ended) {
        video.style.opacity = '1';
        video.play().catch(() => {
          /* Watchdog will retry. */
        });
      }
    };

    ensurePlaying();
    const onVisible = () => ensurePlaying();
    document.addEventListener('visibilitychange', onVisible);
    video.addEventListener('canplay', ensurePlaying);
    video.addEventListener('loadeddata', ensurePlaying);
    video.addEventListener('stalled', ensurePlaying);
    video.addEventListener('waiting', ensurePlaying);
    video.addEventListener('pause', ensurePlaying);

    // Watchdog: if time stops advancing while the hero should be
    // playing, nudge play() first and reload the blob source as a last
    // resort (throttled), so it recovers without a page refresh.
    let lastTime = video.currentTime;
    let stuckChecks = 0;
    let lastReloadAt = 0;
    const watchdog = window.setInterval(() => {
      if (document.visibilityState !== 'visible') return;
      const advancing = Math.abs(video.currentTime - lastTime) > 0.05;
      lastTime = video.currentTime;
      if (advancing && !video.paused) {
        stuckChecks = 0;
        return;
      }
      if (video.readyState < 2 && !video.paused) return; // still loading
      stuckChecks += 1;
      ensurePlaying();
      if (stuckChecks >= 3 && Date.now() - lastReloadAt > 20000) {
        lastReloadAt = Date.now();
        stuckChecks = 0;
        video.style.opacity = '1';
        video.load();
        video.play().catch(() => {
          /* Next watchdog cycle retries. */
        });
      }
    }, 3000);

    return () => {
      document.removeEventListener('visibilitychange', onVisible);
      video.removeEventListener('canplay', ensurePlaying);
      video.removeEventListener('loadeddata', ensurePlaying);
      video.removeEventListener('stalled', ensurePlaying);
      video.removeEventListener('waiting', ensurePlaying);
      video.removeEventListener('pause', ensurePlaying);
      window.clearInterval(watchdog);
    };
  }, [videoSrc]);

  // A decode/source error on the blob: rebuild it from the parts (max
  // twice) instead of sitting on the poster until refresh.
  const handleVideoError = () => {
    if (reloadsRef.current >= 2) return;
    reloadsRef.current += 1;
    loadHeroVideo(true)
      .then((url) => setVideoSrc(url))
      .catch(() => {
        /* Poster remains visible. */
      });
  };

  const { scrollYProgress } = useScroll({
    target: heroRef,
    offset: ['start start', 'end start'],
  });

  // Gentle parallax on the video only (brief). The headline text used to
  // parallax and fade with scroll too — removed: taste forbids parallax
  // on text, and the brief only asks for it on the video.
  const videoY = useTransform(scrollYProgress, [0, 1], ['0%', '10%']);

  // Loop crossfade: the clip's last frame does not match its first, so a
  // hard loop shows a visible cut. Fade the video out over its final
  // 0.9s and back in over the first 0.9s, turning the cut into a smooth
  // dip to black. Done by writing opacity straight to the element so it
  // never triggers a React re-render.
  const handleVideoTimeUpdate = () => {
    const video = videoRef.current;
    if (!video || !Number.isFinite(video.duration) || video.duration <= 0) {
      return;
    }
    if (prefersReduced) {
      video.style.opacity = '1';
      return;
    }
    const FADE_SECONDS = 0.9;
    const t = video.currentTime;
    const remaining = video.duration - t;
    let opacity = 1;
    if (t < FADE_SECONDS) opacity = t / FADE_SECONDS;
    else if (remaining < FADE_SECONDS) opacity = Math.max(0, remaining / FADE_SECONDS);
    video.style.opacity = String(opacity);
  };

  return (
    <section
      id="overview"
      ref={heroRef}
      aria-label="Cyber Vault Hero"
      className="relative flex w-full items-start overflow-hidden bg-void"
    >
      {/* Full-bleed looping background video */}
      <motion.div
        style={prefersReduced ? undefined : { y: videoY }}
        className="pointer-events-none absolute inset-0 h-full w-full"
      >
        <video
          ref={videoRef}
          autoPlay
          loop
          muted
          playsInline
          preload="auto"
          src={videoSrc ?? undefined}
          controlsList="nodownload noplaybackrate"
          disablePictureInPicture
          onContextMenu={(e) => e.preventDefault()}
          onTimeUpdate={handleVideoTimeUpdate}
          onError={handleVideoError}
          style={{ transition: 'opacity 260ms linear' }}
          className="h-full w-full object-cover"
        />
      </motion.div>

      {/* Subtle dark gradient overlays */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-gradient-to-r from-void/90 via-void/55 to-transparent"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-0 h-32 bg-gradient-to-b from-void/85 to-transparent"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 bottom-0 h-32 bg-gradient-to-t from-void to-transparent"
      />

      {/* HUD frame — fills the empty corners without touching the video */}
      <div aria-hidden="true" className="pointer-events-none absolute right-6 top-24 z-10 hidden text-right font-mono-tech text-[10px] leading-relaxed tracking-[0.18em] text-white/40 lg:block">
        <p><span className="text-accent">●</span> SYS.ONLINE</p>
        <p>VAULT // SECURE</p>
        <p>EST. 2026</p>
      </div>
      <div aria-hidden="true" className="pointer-events-none absolute left-5 top-24 z-10 hidden h-10 w-10 border-l border-t border-accent/20 lg:block" />
      <div aria-hidden="true" className="pointer-events-none absolute bottom-8 right-5 z-10 hidden h-10 w-10 border-b border-r border-accent/20 lg:block" />

      {/* Foreground Hero Content */}
      <div className="relative z-10 w-full px-6 pb-20 pt-24 sm:px-10 lg:px-16 lg:pt-28 xl:px-24">
        <div className="max-w-3xl text-left">
          <motion.p
            initial={prefersReduced ? { opacity: 0 } : { opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.4, ease: [0.23, 1, 0.32, 1] }}
            className="mb-5 inline-flex items-center gap-2.5 rounded-full border border-accent/40 bg-accent/10 px-4 py-1.5 font-mono-tech text-[11px] tracking-[0.16em] text-ink"
          >
            <span className="relative flex h-2 w-2">
              <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-accent opacity-70" />
              <span className="relative inline-flex h-2 w-2 rounded-full bg-accent" />
            </span>
            CYBER VAULT // RESEARCH VAULT
          </motion.p>
          <h1 className="font-cyber text-[clamp(1.35rem,2.6vw,2.15rem)] font-semibold uppercase leading-[1.25] tracking-[0.04em]">
            <motion.span
              initial={prefersReduced ? { opacity: 0 } : { opacity: 0, y: 14 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.45, ease: [0.23, 1, 0.32, 1] }}
              className="block min-h-[2.5em] font-medium text-ink-soft [text-shadow:0_0_18px_color-mix(in_srgb,var(--color-ink)_18%,transparent)]"
            >
              Your Security Is Only as Strong as
            </motion.span>
            {/* One-time decode on the second line, reusing text-scramble. */}
            <span className="mt-2 block min-h-[2.5em] bg-gradient-to-r from-ink via-accent to-accent bg-clip-text font-bold text-transparent [filter:drop-shadow(0_0_14px_color-mix(in_srgb,var(--color-accent)_45%,transparent))] lg:min-h-[1.25em]">
              <TextScramble duration={1.2} speed={0.035} as="span">
                Your Weakest Line of Code
              </TextScramble>
            </span>
          </h1>

          <motion.p
            initial={prefersReduced ? { opacity: 0 } : { opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.45, delay: 0.15, ease: [0.23, 1, 0.32, 1] }}
            className="mt-5 max-w-xl text-base leading-relaxed text-ink-soft sm:text-lg"
          >
            Your research books, notes and command library — locked in one
            vault, with your crew in the group chat and Scout on watch.
          </motion.p>

          <TerminalTicker />

          <motion.div
            initial={prefersReduced ? { opacity: 0 } : { opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.45, delay: 0.25, ease: [0.23, 1, 0.32, 1] }}
            className="mt-8 flex flex-wrap items-center gap-3.5"
          >
            <HeroButton
              onClick={() => onOpenTab('my-research')}
              className="group relative overflow-hidden inline-flex items-center gap-2 rounded-full bg-ink px-6 py-3 font-mono-tech text-xs font-semibold tracking-[0.04em] text-void shadow-[0_12px_32px_rgba(255,255,255,0.12)] hover:bg-white"
            >
              <span className="pointer-events-none absolute inset-0 -translate-x-full bg-gradient-to-r from-transparent via-black/10 to-transparent transition-transform duration-500 group-hover:translate-x-full" />
              <span>MY RESEARCH</span>
              <ArrowUpRight className="h-3.5 w-3.5 transition-transform duration-150 group-hover:translate-x-0.5 group-hover:-translate-y-0.5" />
            </HeroButton>
          </motion.div>

          <motion.p
            initial={prefersReduced ? { opacity: 0 } : { opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.45, delay: 0.4, ease: [0.23, 1, 0.32, 1] }}
            className="mt-6 flex items-center gap-3.5"
          >
            <span aria-hidden="true" className="h-px w-10 bg-gradient-to-r from-transparent to-accent" />
            <span className="font-cyber text-[13px] font-medium uppercase tracking-[0.38em] text-ink-soft">
              By <span className="bg-gradient-to-r from-ink to-accent bg-clip-text font-bold text-transparent">Willix</span>
            </span>
            <span aria-hidden="true" className="h-px w-10 bg-gradient-to-l from-transparent to-accent" />
          </motion.p>
        </div>
      </div>

      {/* Scroll Hint — gentle bob on taste's --m-bob 3.2s cycle. */}
      <motion.a
        href="#vault-overview-content"
        aria-label="Scroll to vault overview"
        initial={{ opacity: 0 }}
        animate={prefersReduced ? { opacity: 1 } : { opacity: 1, y: [0, 6, 0] }}
        transition={
          prefersReduced
            ? { duration: 0.3 }
            : { duration: 3.2, repeat: Infinity, ease: 'easeInOut' }
        }
        className="absolute bottom-7 left-1/2 z-10 -translate-x-1/2 rounded-full border border-accent/15 bg-void/70 p-2 text-muted transition-colors hover:border-accent/50 hover:text-ink"
      >
        <ChevronDown className="h-4 w-4" />
      </motion.a>
    </section>
  );
}
