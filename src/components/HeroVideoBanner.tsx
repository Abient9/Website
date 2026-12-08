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
    <p className="mt-5 flex h-10 w-[260px] max-w-full items-center overflow-hidden whitespace-nowrap rounded-lg border border-white/10 bg-[#050507]/70 px-3.5 font-mono-tech text-xs text-[#9CA3B0]">
      <span className="text-[#FF4D58]">{current.slice(0, 1)}</span>
      <span>{current.slice(1)}</span>
      {!prefersReduced && (
        <span className="ml-0.5 inline-block h-3.5 w-1.5 animate-pulse bg-[#FF4D58] align-middle" />
      )}
    </p>
  );
}

interface HeroVideoBannerProps {
  onOpenTab: (tab: VaultTabId) => void;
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

  // Hero video loading — built so download managers (IDM) can NEVER grab
  // it. IDM intercepted the direct .mp4, then the fetch for the renamed
  // .bin (it sniffs the MP4 header / video content and pops its download
  // dialog, which also left the hero static on the poster). So the video
  // now ships as 12 small XOR-obfuscated text parts
  // (public/video/hero-part-00.txt … hero-part-11.txt): no .mp4/.bin URL
  // is ever requested, no part contains a recognisable video header, and
  // there is deliberately NO direct-URL fallback. The parts are fetched,
  // decoded in memory, reassembled into a Blob and played from an object
  // URL. (This is anti-sniffing, not encryption — the key is right here.)
  const [videoSrc, setVideoSrc] = useState<string | null>(null);

  useEffect(() => {
    let objectUrl: string | null = null;
    let cancelled = false;
    const PARTS = 12;
    const KEY = [0xa7, 0x3c, 0x91, 0x5e];

    const loadParts = async (): Promise<Blob> => {
      const buffers = await Promise.all(
        Array.from({ length: PARTS }, async (_, i) => {
          const res = await fetch(
            `/video/hero-part-${String(i).padStart(2, '0')}.txt`
          );
          if (!res.ok) throw new Error(`Hero part ${i} failed: ${res.status}`);
          return res.arrayBuffer();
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
    };

    (async () => {
      try {
        const blob = await loadParts();
        if (cancelled) return;
        objectUrl = URL.createObjectURL(blob);
        setVideoSrc(objectUrl);
      } catch {
        // One quiet retry; if that fails too, the poster stays. Never fall
        // back to a direct video URL — that is what IDM grabs.
        try {
          await new Promise((r) => setTimeout(r, 1000));
          if (cancelled) return;
          const blob = await loadParts();
          if (cancelled) return;
          objectUrl = URL.createObjectURL(blob);
          setVideoSrc(objectUrl);
        } catch {
          /* Poster remains visible. */
        }
      }
    })();

    return () => {
      cancelled = true;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, []);

  // The src is set after mount (once the blob URL exists), so kick off
  // playback explicitly; the video is muted, so autoplay is allowed.
  useEffect(() => {
    if (videoSrc) {
      videoRef.current?.play().catch(() => {
        /* Autoplay blocked — poster stays visible. */
      });
    }
  }, [videoSrc]);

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
      className="relative flex w-full items-start overflow-hidden bg-[#050507]"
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
          poster="/video/hero-poster.jpg"
          src={videoSrc ?? undefined}
          controlsList="nodownload noplaybackrate"
          disablePictureInPicture
          onContextMenu={(e) => e.preventDefault()}
          onTimeUpdate={handleVideoTimeUpdate}
          style={{ transition: 'opacity 260ms linear' }}
          className="h-full w-full object-cover"
        />
      </motion.div>

      {/* Subtle dark gradient overlays */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-gradient-to-r from-[#050507]/90 via-[#050507]/55 to-transparent"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-0 h-32 bg-gradient-to-b from-[#050507]/85 to-transparent"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 bottom-0 h-32 bg-gradient-to-t from-[#050507] to-transparent"
      />

      {/* HUD frame — fills the empty corners without touching the video */}
      <div aria-hidden="true" className="pointer-events-none absolute right-6 top-24 z-10 hidden text-right font-mono-tech text-[10px] leading-relaxed tracking-[0.18em] text-white/40 lg:block">
        <p><span className="text-[#FF4D58]">●</span> SYS.ONLINE</p>
        <p>VAULT // SECURE</p>
        <p>EST. 2026</p>
      </div>
      <div aria-hidden="true" className="pointer-events-none absolute left-5 top-24 z-10 hidden h-10 w-10 border-l border-t border-white/20 lg:block" />
      <div aria-hidden="true" className="pointer-events-none absolute bottom-8 right-5 z-10 hidden h-10 w-10 border-b border-r border-white/20 lg:block" />

      {/* Foreground Hero Content */}
      <div className="relative z-10 w-full px-6 pb-20 pt-24 sm:px-10 lg:px-16 lg:pt-28 xl:px-24">
        <div className="max-w-3xl text-left">
          <motion.p
            initial={prefersReduced ? { opacity: 0 } : { opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.4, ease: [0.23, 1, 0.32, 1] }}
            className="mb-5 inline-flex items-center gap-2.5 rounded-full border border-[#E11D2E]/40 bg-[#E11D2E]/10 px-4 py-1.5 font-mono-tech text-[11px] tracking-[0.16em] text-[#FF8A93]"
          >
            <span className="relative flex h-2 w-2">
              <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-[#FF4D58] opacity-70" />
              <span className="relative inline-flex h-2 w-2 rounded-full bg-[#FF4D58]" />
            </span>
            CYBER VAULT // RESEARCH VAULT
          </motion.p>
          <h1 className="font-cyber text-[clamp(1.35rem,2.6vw,2.15rem)] font-semibold uppercase leading-[1.25] tracking-[0.04em]">
            <motion.span
              initial={prefersReduced ? { opacity: 0 } : { opacity: 0, y: 14 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.45, ease: [0.23, 1, 0.32, 1] }}
              className="block min-h-[2.5em] font-medium text-[#C6CBD4] [text-shadow:0_0_18px_rgba(243,244,246,0.18)]"
            >
              Your Security Is Only as Strong as
            </motion.span>
            {/* One-time decode on the second line, reusing text-scramble. */}
            <span className="mt-2 block min-h-[2.5em] bg-gradient-to-r from-[#FF8A93] via-[#FF4D58] to-[#E11D2E] bg-clip-text font-bold text-transparent [filter:drop-shadow(0_0_14px_rgba(225,29,46,0.45))] lg:min-h-[1.25em]">
              <TextScramble duration={1.2} speed={0.035} as="span">
                Your Weakest Line of Code
              </TextScramble>
            </span>
          </h1>

          <motion.p
            initial={prefersReduced ? { opacity: 0 } : { opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.45, delay: 0.15, ease: [0.23, 1, 0.32, 1] }}
            className="mt-5 max-w-xl text-base leading-relaxed text-[#C6CBD4] sm:text-lg"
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
              className="group relative overflow-hidden inline-flex items-center gap-2 rounded-full bg-[#F3F4F6] px-6 py-3 font-mono-tech text-xs font-semibold tracking-[0.04em] text-[#050507] shadow-[0_12px_32px_rgba(255,255,255,0.12)] hover:bg-white"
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
            <span aria-hidden="true" className="h-px w-10 bg-gradient-to-r from-transparent to-[#E11D2E]" />
            <span className="font-cyber text-[13px] font-medium uppercase tracking-[0.38em] text-[#C6CBD4]">
              By <span className="bg-gradient-to-r from-[#FF8A93] to-[#E11D2E] bg-clip-text font-bold text-transparent">Willix</span>
            </span>
            <span aria-hidden="true" className="h-px w-10 bg-gradient-to-l from-transparent to-[#E11D2E]" />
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
        className="absolute bottom-7 left-1/2 z-10 -translate-x-1/2 rounded-full border border-white/15 bg-[#0D0E12]/70 p-2 text-[#9CA3B0] transition-colors hover:border-[#E11D2E]/50 hover:text-white"
      >
        <ChevronDown className="h-4 w-4" />
      </motion.a>
    </section>
  );
}
