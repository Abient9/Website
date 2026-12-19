/**
 * Cyber Vault UI sound effects — fully synthesized with WebAudio,
 * no audio files. Sounds only start after the first user gesture
 * (browser autoplay rule). Mute choice saved in localStorage.
 */

let ctx: AudioContext | null = null;
let master: GainNode | null = null;
let lastHover = 0;

export function sfxEnabled(): boolean {
  try {
    return localStorage.getItem('cv-sfx') !== 'off';
  } catch {
    return true;
  }
}

export function setSfxEnabled(on: boolean) {
  try {
    localStorage.setItem('cv-sfx', on ? 'on' : 'off');
  } catch {
    /* storage unavailable; choice lasts this visit only via ctx state */
  }
  if (!on && ctx) void ctx.suspend();
  if (on && ctx) void ctx.resume();
}

function ensureCtx(): AudioContext | null {
  if (!sfxEnabled()) return null;
  try {
    if (!ctx) {
      const AC =
        window.AudioContext ??
        (window as unknown as { webkitAudioContext?: typeof AudioContext })
          .webkitAudioContext;
      if (!AC) return null;
      ctx = new AC();
      master = ctx.createGain();
      master.gain.value = 0.5;
      master.connect(ctx.destination);
    }
    if (ctx.state === 'suspended') void ctx.resume();
    return ctx;
  } catch {
    return null;
  }
}

/** Short sine blip with a pitch glide. */
function tone(
  from: number,
  to: number,
  duration: number,
  gain: number,
  type: OscillatorType = 'sine',
  delay = 0
) {
  const ac = ensureCtx();
  if (!ac || !master) return;
  const t0 = ac.currentTime + delay;
  const osc = ac.createOscillator();
  const g = ac.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(from, t0);
  osc.frequency.exponentialRampToValueAtTime(Math.max(to, 1), t0 + duration);
  g.gain.setValueAtTime(0, t0);
  g.gain.linearRampToValueAtTime(gain, t0 + 0.008);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + duration);
  osc.connect(g).connect(master);
  osc.start(t0);
  osc.stop(t0 + duration + 0.05);
}

/** Filtered noise sweep — the whoosh. */
function noiseSweep(duration: number, gain: number, fromHz: number, toHz: number) {
  const ac = ensureCtx();
  if (!ac || !master) return;
  const t0 = ac.currentTime;
  const buffer = ac.createBuffer(1, Math.ceil(ac.sampleRate * duration), ac.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
  const src = ac.createBufferSource();
  src.buffer = buffer;
  const filter = ac.createBiquadFilter();
  filter.type = 'bandpass';
  filter.Q.value = 1.4;
  filter.frequency.setValueAtTime(fromHz, t0);
  filter.frequency.exponentialRampToValueAtTime(toHz, t0 + duration);
  const g = ac.createGain();
  g.gain.setValueAtTime(0, t0);
  g.gain.linearRampToValueAtTime(gain, t0 + duration * 0.35);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + duration);
  src.connect(filter).connect(g).connect(master);
  src.start(t0);
}

/** Very quiet tick on hover, throttled so sweeping menus stay calm. */
export function playHover() {
  const now = performance.now();
  if (now - lastHover < 70) return;
  lastHover = now;
  tone(1250, 980, 0.07, 0.04, 'triangle');
}

/** Soft click blip. */
export function playClick() {
  tone(880, 620, 0.09, 0.05, 'triangle');
  tone(1760, 1240, 0.06, 0.018, 'sine');
}

/** Tab-switch whoosh. */
export function playWhoosh() {
  noiseSweep(0.38, 0.11, 500, 2800);
  tone(320, 680, 0.3, 0.045, 'sine');
}

/** Deep two-note pulse for login success. */
export function playSuccess() {
  tone(196, 196, 0.5, 0.09, 'sine');
  tone(392, 392, 0.55, 0.07, 'sine', 0.09);
  tone(784, 784, 0.6, 0.045, 'triangle', 0.18);
}

/** Scout panel opening — rising chirp. */
export function playOpen() {
  tone(620, 1180, 0.18, 0.07, 'triangle');
  noiseSweep(0.18, 0.03, 900, 3000);
}

/** Scout panel closing — falling chirp. */
export function playClose() {
  tone(980, 520, 0.17, 0.065, 'triangle');
}

/** Palette switch — little arpeggio. */
export function playPalette() {
  tone(660, 660, 0.1, 0.04, 'triangle');
  tone(880, 880, 0.1, 0.04, 'triangle', 0.06);
  tone(1320, 1320, 0.14, 0.035, 'triangle', 0.12);
}

/** Map-tree node hover — soft sonar ping, higher for deeper nodes. */
export function playNodeHover(depth = 0) {
  const base = 520 + Math.min(depth, 3) * 160;
  tone(base, base * 1.5, 0.14, 0.05, 'sine');
  tone(base * 2, base * 2.4, 0.1, 0.02, 'triangle');
}

/** Unlock audio on the first real gesture so hover ticks work after. */
export function unlockSfx() {
  ensureCtx();
}
