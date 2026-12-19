/**
 * Cyber Vault UI sound effects — synthesized with WebAudio, no files.
 * Professional UI voicing (like Linear / iOS): short filtered noise
 * taps and soft low thocks. No melodies, no reverb, nothing musical.
 * Sounds only start after the first user gesture (browser rule).
 * Mute choice saved in localStorage.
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
    /* storage unavailable */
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
      master.gain.value = 0.9;
      master.connect(ctx.destination);
    }
    if (ctx.state === 'suspended') void ctx.resume();
    return ctx;
  } catch {
    return null;
  }
}

/** Unlock audio on the first real gesture so hover sounds work after. */
export function unlockSfx() {
  ensureCtx();
}

/** Short filtered noise burst — a tap / tick, not a tone. */
function tap(
  duration: number,
  gain: number,
  filterHz: number,
  type: BiquadFilterType = 'bandpass',
  delay = 0
) {
  const ac = ensureCtx();
  if (!ac || !master) return;
  const t0 = ac.currentTime + delay;
  const buffer = ac.createBuffer(
    1,
    Math.ceil(ac.sampleRate * duration),
    ac.sampleRate
  );
  const data = buffer.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
  const src = ac.createBufferSource();
  src.buffer = buffer;
  const filter = ac.createBiquadFilter();
  filter.type = type;
  filter.frequency.value = filterHz;
  filter.Q.value = 0.9;
  const g = ac.createGain();
  g.gain.setValueAtTime(gain, t0);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + duration);
  src.connect(filter).connect(g).connect(master);
  src.start(t0);
}

/** Soft low thock — sine body with a fast pitch drop, like a key press. */
function thock(freq: number, gain: number, duration = 0.09, delay = 0) {
  const ac = ensureCtx();
  if (!ac || !master) return;
  const t0 = ac.currentTime + delay;
  const osc = ac.createOscillator();
  osc.type = 'sine';
  osc.frequency.setValueAtTime(freq, t0);
  osc.frequency.exponentialRampToValueAtTime(freq * 0.55, t0 + duration);
  const g = ac.createGain();
  g.gain.setValueAtTime(gain, t0);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + duration);
  osc.connect(g).connect(master);
  osc.start(t0);
  osc.stop(t0 + duration + 0.02);
}

/** Smooth air swell for tab switches. */
function swell(duration: number, gain: number, fromHz: number, toHz: number) {
  const ac = ensureCtx();
  if (!ac || !master) return;
  const t0 = ac.currentTime;
  const buffer = ac.createBuffer(
    1,
    Math.ceil(ac.sampleRate * duration),
    ac.sampleRate
  );
  const data = buffer.getChannelData(0);
  let last = 0;
  for (let i = 0; i < data.length; i++) {
    const white = Math.random() * 2 - 1;
    last = last * 0.72 + white * 0.28;
    data[i] = last * 2.2;
  }
  const src = ac.createBufferSource();
  src.buffer = buffer;
  const filter = ac.createBiquadFilter();
  filter.type = 'lowpass';
  filter.Q.value = 0.6;
  filter.frequency.setValueAtTime(fromHz, t0);
  filter.frequency.exponentialRampToValueAtTime(toHz, t0 + duration);
  const g = ac.createGain();
  g.gain.setValueAtTime(0, t0);
  g.gain.linearRampToValueAtTime(gain, t0 + duration * 0.45);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + duration);
  src.connect(filter).connect(g).connect(master);
  src.start(t0);
}

/** Very subtle hover tick. Throttled. */
export function playHover() {
  const now = performance.now();
  if (now - lastHover < 80) return;
  lastHover = now;
  tap(0.025, 0.035, 2600);
}

/** Click: soft thock + faint tap on top. */
export function playClick() {
  thock(210, 0.16, 0.08);
  tap(0.03, 0.05, 1800);
}

/** Map-tree node hover: slightly deeper tap, pitch by depth. */
export function playNodeHover(depth = 0) {
  tap(0.035, 0.06, 1400 + Math.min(depth, 3) * 350);
  thock(320 + Math.min(depth, 3) * 60, 0.05, 0.06);
}

/** Tab switch: air swell only. */
export function playWhoosh() {
  swell(0.34, 0.07, 380, 2200);
}

/** Login success: two soft thumps, low then slightly higher. */
export function playSuccess() {
  thock(150, 0.22, 0.16);
  thock(225, 0.18, 0.2, 0.11);
  tap(0.05, 0.04, 2400, 'bandpass', 0.11);
}

/** Scout opening: soft upward tap pair. */
export function playOpen() {
  tap(0.04, 0.07, 1500);
  tap(0.04, 0.07, 2100, 'bandpass', 0.055);
}

/** Scout closing: soft downward tap pair. */
export function playClose() {
  tap(0.04, 0.07, 2000);
  tap(0.04, 0.06, 1350, 'bandpass', 0.055);
}

/** Palette switch: three quick taps stepping up. */
export function playPalette() {
  tap(0.035, 0.07, 1300);
  tap(0.035, 0.07, 1750, 'bandpass', 0.05);
  tap(0.045, 0.075, 2300, 'bandpass', 0.1);
}
