import { useEffect, useState } from 'react';
import { Palette } from 'lucide-react';
import { playPalette } from '@/lib/sfx';

/** Small floating button that cycles the site colour palette.
 *  Choice is saved in localStorage and applied as data-palette on <html>;
 *  the palettes themselves live in index.css. */
const PALETTES = [
  { id: 'blue', label: 'Blue Charcoal', dots: ['#001619', '#50E8F4', '#C7F8FE'] },
  { id: 'forest', label: 'Pitch Black Forest', dots: ['#012F25', '#FC7D14', '#FAF2A0'] },
  { id: 'liberty', label: 'Liberty Blue', dots: ['#0C1433', '#FF4033', '#58D4F9'] },
  { id: 'crimson', label: 'Original Crimson', dots: ['#0D0E12', '#E11D2E', '#F3F4F6'] },
] as const;

type PaletteId = (typeof PALETTES)[number]['id'];

const PALETTE_BACKGROUNDS: Record<PaletteId, string> = {
  blue: '#001619',
  forest: '#012F25',
  liberty: '#0C1433',
  crimson: '#0D0E12',
};

function applyPalette(id: PaletteId) {
  document.documentElement.dataset.palette = id;
  document
    .querySelector('meta[name="theme-color"]')
    ?.setAttribute('content', PALETTE_BACKGROUNDS[id]);
  try {
    localStorage.setItem('cv-palette', id);
  } catch {
    /* storage unavailable; palette still applies for this visit */
  }
}

export function PaletteButton() {
  const [index, setIndex] = useState(0);

  useEffect(() => {
    let saved: string | null = null;
    try {
      saved = localStorage.getItem('cv-palette');
    } catch {
      saved = null;
    }
    const found = PALETTES.findIndex((p) => p.id === saved);
    if (found > 0) {
      setIndex(found);
      document.documentElement.dataset.palette = PALETTES[found].id;
    } else {
      document.documentElement.dataset.palette = 'blue';
    }
  }, []);

  const current = PALETTES[index];
  const next = PALETTES[(index + 1) % PALETTES.length];

  return (
    <button
      type="button"
      data-sfx="own"
      title={`Palette: ${current.label}. Click for ${next.label}.`}
      aria-label={`Colour palette ${current.label}. Switch to ${next.label}.`}
      onClick={() => {
        const nextIndex = (index + 1) % PALETTES.length;
        setIndex(nextIndex);
        applyPalette(PALETTES[nextIndex].id);
        playPalette();
      }}
      className="btn-tactile fixed bottom-20 left-5 z-[80] flex h-10 w-10 items-center justify-center rounded-full border border-accent/30 bg-void/90 text-accent shadow-[0_0_18px_color-mix(in_srgb,var(--color-accent)_25%,transparent)] backdrop-blur hover:border-accent/60"
    >
      <Palette className="h-4.5 w-4.5" aria-hidden="true" />
      <span aria-hidden="true" className="absolute -bottom-1 left-1/2 flex -translate-x-1/2 gap-0.5">
        {next.dots.map((dot) => (
          <span
            key={dot}
            className="h-1.5 w-1.5 rounded-full border border-black/40"
            style={{ backgroundColor: dot }}
          />
        ))}
      </span>
    </button>
  );
}
