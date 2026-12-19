/**
 * Cyber Vault UI sound effects — synthesized with WebAudio, no files.
 * Voiced like a premium product: soft sine/triangle tones on a
 * C-major pentatonic scale, gentle low-pass filtering, a touch of
 * generated reverb and compression. Nothing harsh, nothing loud.
 * Sounds only start after the first user gesture (browser rule).
 * Mute choice saved in localStorage.
 */

let ctx: AudioContext | null = null;
let master: GainNode | null = null;
let reverbSend: GainNode | null = null;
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

      // Master chain: gentle low-pass -> compressor -> out.
      const lowpass = ctx.createBiquadFilter();
      lowpass.type = 'lowpass';
      lowpass.frequency.value = 6800;
      lowpass.Q.value = 0.4;
      const comp = ctx.createDynamicsCompressor();
      comp.threshold.value = -24;
      comp.ratio.value = 6;
      comp.attack.value = 0.004;
      comp.release.value = 0.18;
      master = ctx.createGain();
      master.gain.value = 0.9;
      master.connect(lowpass).connect(comp).connect(ctx.destination);

      // Small generated-impulse reverb, mixed low for polish.
      const convolver = ctx.createConvolver();
      const length = Math.floor(ctx.sampleRate * 1.1);
      const impulse = ctx.createBuffer(2, length, ctx.sampleRate);
      for (let ch = 0; ch < 2; ch++) {
        const data = impulse.getChannelData(ch);
        for (let i = 0; i < length; i++) {
          data[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / length, 2.6);
        }
      }
      convolver.buffer = impulse;
      const wet = ctx.createGain();
      wet.gain.value = 0.16;
      reverbSend = ctx.createGain();
      reverbSend.gain.value = 1;
      reverbSend.connect(convolver).connect(wet).connect(master);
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

/**
 * One soft musical note: sine fundamental + quiet octave harmonic,
 * slow-ish attack, long exponential decay (marimba / felt-piano feel).
 */
function note(freq: number, gain: number, decay = 0.5, delay = 0) {
  const ac = ensureCtx();
  if (!ac || !master || !reverbSend) return;
  const t0 = ac.currentTime + delay;
  const out = ac.createGain();
  out.gain.setValueAtTime(0, t0);
  out.gain.linearRampToValueAtTime(gain, t0 + 0.012);
  out.gain.exponentialRampToValueAtTime(0.0001, t0 + decay);
  out.connect(master);
  out.connect(reverbSend);

  const fundamental = ac.createOscillator();
  fundamental.type = 'sine';
  fundamental.frequency.value = freq;
  fundamental.connect(out);
  fundamental.start(t0);
  fundamental.stop(t0 + decay + 0.05);

  const harmonicGain = ac.createGain();
  harmonicGain.gain.value = 0.22;
  const harmonic = ac.createOscillator();
  harmonic.type = 'sine';
  harmonic.frequency.value = freq * 2;
  harmonic.connect(harmonicGain).connect(out);
  harmonic.start(t0);
  harmonic.stop(t0 + decay + 0.05);
}

/** Smooth filtered-noise swell — the professional whoosh. */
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
    // Pink-ish noise: softer than white noise.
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

// C-major pentatonic reference notes.
const C5 = 523.25;
const D5 = 587.33;
const E5 = 659.25;
const G5 = 783.99;
const A5 = 880;
const C6 = 1046.5;
const E6 = 1318.5;

/** Barely-there hover tick — felt more than heard. Throttled. */
export function playHover() {
  const now = performance.now();
  if (now - lastHover < 80) return;
  lastHover = now;
  note(C6, 0.016, 0.18);
}

/** Soft, confident click: two close notes, quick decay. */
export function playClick() {
  note(E5, 0.05, 0.28);
  note(G5, 0.028, 0.32, 0.035);
}

/** Map-tree node hover — marimba ping, pitch rises with depth. */
export function playNodeHover(depth = 0) {
  const scale = [C5, E5, G5, A5];
  note(scale[Math.min(depth, 3)], 0.045, 0.55);
}

/** Tab switch — smooth air swell with a soft rising note under it. */
export function playWhoosh() {
  swell(0.42, 0.05, 420, 2400);
  note(C5, 0.03, 0.5, 0.05);
  note(G5, 0.024, 0.55, 0.14);
}

/** Login success — warm major chord, notes blooming in sequence. */
export function playSuccess() {
  note(C5 / 2, 0.07, 1.1);
  note(E5, 0.045, 1.0, 0.1);
  note(G5, 0.04, 1.05, 0.2);
  note(C6, 0.035, 1.15, 0.3);
}

/** Scout opening — gentle two-note rise. */
export function playOpen() {
  note(E5, 0.045, 0.45);
  note(A5, 0.04, 0.55, 0.09);
}

/** Scout closing — gentle two-note fall. */
export function playClose() {
  note(G5, 0.04, 0.4);
  note(D5, 0.036, 0.5, 0.09);
}

/** Palette switch — small major triad arpeggio. */
export function playPalette() {
  note(C5, 0.042, 0.5);
  note(E5, 0.042, 0.55, 0.07);
  note(G5, 0.04, 0.65, 0.14);
  note(E6, 0.02, 0.7, 0.21);
}
