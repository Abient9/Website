import { useState } from 'react';
import { Volume2, VolumeX } from 'lucide-react';
import { playClick, setSfxEnabled, sfxEnabled } from '@/lib/sfx';

/** Small floating mute toggle for the UI sound effects, sitting
 *  above the palette button. Choice is saved in localStorage. */
export function SoundButton() {
  const [on, setOn] = useState(() => sfxEnabled());

  return (
    <button
      type="button"
      data-sfx="own"
      title={on ? 'Sound on. Click to mute.' : 'Sound off. Click to unmute.'}
      aria-label={on ? 'Mute sound effects' : 'Unmute sound effects'}
      aria-pressed={on}
      onClick={() => {
        const next = !on;
        setOn(next);
        setSfxEnabled(next);
        if (next) playClick();
      }}
      className="btn-tactile fixed bottom-[8.75rem] left-5 z-[80] flex h-10 w-10 items-center justify-center rounded-full border border-accent/30 bg-void/90 text-accent shadow-[0_0_18px_color-mix(in_srgb,var(--color-accent)_25%,transparent)] backdrop-blur hover:border-accent/60"
    >
      {on ? (
        <Volume2 className="h-4.5 w-4.5" aria-hidden="true" />
      ) : (
        <VolumeX className="h-4.5 w-4.5 opacity-60" aria-hidden="true" />
      )}
    </button>
  );
}
