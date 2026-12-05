// Synthesized instruments for Tenka's sound: everything is made with the Web
// Audio API at run time, so the game ships no audio files.
//
//   koto        plucked string (Karplus-Strong, rendered once per pitch)
//   shakuhachi  breathy bamboo flute: soft sine/triangle, noise breath, vibrato
//   taiko       big drum: falling sine plus a thud of noise
//   kane/gong   inharmonic metal partials with a long decay
//   hyoshigi    wooden clappers / blocks
//   horagai     conch-shell horn, the call to battle

export interface Bus {
  ctx: BaseAudioContext;
  /** Where instruments connect: dry plus a little reverb. */
  out: AudioNode;
}

/** A reverb send shared by everything on a bus. */
export function makeBus(ctx: BaseAudioContext, dest: AudioNode, wet = 0.25): Bus {
  const input = ctx.createGain();
  const dry = ctx.createGain();
  const send = ctx.createGain();
  send.gain.value = wet;
  const verb = ctx.createConvolver();
  verb.buffer = impulse(ctx, 2.6, 2.8);
  input.connect(dry).connect(dest);
  input.connect(send).connect(verb).connect(dest);
  return { ctx, out: input };
}

function impulse(ctx: BaseAudioContext, seconds: number, decay: number): AudioBuffer {
  const n = Math.floor(ctx.sampleRate * seconds);
  const buf = ctx.createBuffer(2, n, ctx.sampleRate);
  for (let ch = 0; ch < 2; ch++) {
    const d = buf.getChannelData(ch);
    for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / n, decay);
  }
  return buf;
}

const noiseCache = new WeakMap<BaseAudioContext, AudioBuffer>();
function noise(ctx: BaseAudioContext): AudioBuffer {
  let b = noiseCache.get(ctx);
  if (!b) {
    b = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const d = b.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    noiseCache.set(ctx, b);
  }
  return b;
}

/** Gain node with an attack/decay envelope, started at `t`. */
function env(ctx: BaseAudioContext, t: number, peak: number, attack: number, decay: number): GainNode {
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(Math.max(peak, 0.0002), t + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, t + attack + decay);
  return g;
}

function noiseBurst(b: Bus, t: number, opts: { type: BiquadFilterType; freq: number; q?: number; gain: number; attack?: number; decay: number; pan?: number }): void {
  const { ctx } = b;
  const src = ctx.createBufferSource();
  src.buffer = noise(ctx);
  const f = ctx.createBiquadFilter();
  f.type = opts.type;
  f.frequency.value = opts.freq;
  f.Q.value = opts.q ?? 1;
  const g = env(ctx, t, opts.gain, opts.attack ?? 0.002, opts.decay);
  let node: AudioNode = src.connect(f).connect(g);
  if (opts.pan) {
    const p = ctx.createStereoPanner();
    p.pan.value = opts.pan;
    node = node.connect(p);
  }
  node.connect(b.out);
  src.start(t, Math.random() * 1.5);
  src.stop(t + (opts.attack ?? 0.002) + opts.decay + 0.05);
}

export const midiHz = (m: number) => 440 * Math.pow(2, (m - 69) / 12);

// ---- Koto ---------------------------------------------------------------------

const kotoCache = new Map<string, AudioBuffer>();

/** Karplus-Strong pluck: a burst of noise in a damped delay line. */
function kotoBuffer(ctx: BaseAudioContext, midi: number): AudioBuffer {
  const key = `${ctx.sampleRate}:${midi}`;
  const hit = kotoCache.get(key);
  if (hit) return hit;
  const sr = ctx.sampleRate;
  const seconds = midi < 50 ? 3.2 : 2.4;
  const buf = ctx.createBuffer(1, Math.floor(sr * seconds), sr);
  const d = buf.getChannelData(0);
  const period = sr / midiHz(midi);
  const n = Math.floor(period);
  const frac = period - n;
  const line = new Float32Array(n + 2);
  // A bright pick: noise, lightly smoothed.
  let prev = 0;
  for (let i = 0; i < line.length; i++) {
    const r = Math.random() * 2 - 1;
    line[i] = prev = prev * 0.3 + r * 0.7;
  }
  const damp = midi < 50 ? 0.9985 : 0.996;
  let idx = 0;
  for (let i = 0; i < d.length; i++) {
    const a = line[idx]!;
    const bIdx = (idx + 1) % (n + 1);
    const b = line[bIdx]!;
    const out = a + (b - a) * frac;
    d[i] = out;
    line[idx] = damp * 0.5 * (a + b);
    idx = bIdx;
  }
  // Normalise and fade the tail.
  let peak = 0;
  for (const v of d) peak = Math.max(peak, Math.abs(v));
  const tail = Math.floor(sr * 0.2);
  for (let i = 0; i < d.length; i++) {
    d[i] = (d[i]! / (peak || 1)) * (i > d.length - tail ? (d.length - i) / tail : 1);
  }
  kotoCache.set(key, buf);
  return buf;
}

export function koto(b: Bus, t: number, midi: number, vel = 0.5, pan = 0): void {
  const { ctx } = b;
  const src = ctx.createBufferSource();
  src.buffer = kotoBuffer(ctx, midi);
  // Koto players often press the string after plucking: a slight bend up.
  if (Math.random() < 0.12) src.playbackRate.setTargetAtTime(Math.pow(2, 1 / 12), t + 0.25, 0.08);
  const body = ctx.createBiquadFilter();
  body.type = 'peaking';
  body.frequency.value = 900;
  body.gain.value = 4;
  const lp = ctx.createBiquadFilter();
  lp.type = 'lowpass';
  lp.frequency.value = 2200 + vel * 3000;
  const g = ctx.createGain();
  g.gain.value = vel * 0.55;
  const p = ctx.createStereoPanner();
  p.pan.value = pan;
  src.connect(body).connect(lp).connect(g).connect(p).connect(b.out);
  src.start(t);
}

// ---- Shakuhachi ---------------------------------------------------------------

export function shakuhachi(b: Bus, t: number, midi: number, dur: number, vel = 0.4): void {
  const { ctx } = b;
  const f = midiHz(midi);
  const osc = ctx.createOscillator();
  osc.type = 'triangle';
  // Notes are often approached from below (meri-kari).
  osc.frequency.setValueAtTime(f * 0.94, t);
  osc.frequency.exponentialRampToValueAtTime(f, t + 0.18);
  const sine = ctx.createOscillator();
  sine.frequency.setValueAtTime(f * 0.94, t);
  sine.frequency.exponentialRampToValueAtTime(f, t + 0.18);
  // Vibrato that grows through the note.
  const lfo = ctx.createOscillator();
  lfo.frequency.value = 5;
  const depth = ctx.createGain();
  depth.gain.setValueAtTime(0, t);
  depth.gain.linearRampToValueAtTime(f * 0.012, t + dur * 0.8);
  lfo.connect(depth);
  depth.connect(osc.frequency);
  depth.connect(sine.frequency);
  const lp = ctx.createBiquadFilter();
  lp.type = 'lowpass';
  lp.frequency.value = f * 3;
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(vel * 0.22, t + 0.25);
  g.gain.setValueAtTime(vel * 0.22, t + dur * 0.7);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  const sg = ctx.createGain();
  sg.gain.value = 0.8;
  osc.connect(lp);
  sine.connect(sg).connect(lp);
  lp.connect(g).connect(b.out);
  for (const o of [osc, sine, lfo]) {
    o.start(t);
    o.stop(t + dur + 0.05);
  }
  // Breath: band-passed noise at the pitch, strongest at the attack.
  noiseBurst(b, t, { type: 'bandpass', freq: f * 2, q: 3, gain: vel * 0.12, attack: 0.08, decay: dur * 0.9 });
  noiseBurst(b, t, { type: 'highpass', freq: 3000, gain: vel * 0.05, attack: 0.02, decay: 0.25 });
}

// ---- Percussion ---------------------------------------------------------------

/** Taiko: `size` 0..1 from shime-daiko (small, tight) to ō-daiko (huge). */
export function taiko(b: Bus, t: number, vel = 0.7, size = 0.7, pan = 0): void {
  const { ctx } = b;
  const top = 160 - size * 80;
  const osc = ctx.createOscillator();
  osc.frequency.setValueAtTime(top, t);
  osc.frequency.exponentialRampToValueAtTime(top * 0.45, t + 0.25 + size * 0.2);
  const g = env(ctx, t, vel * 0.9, 0.004, 0.5 + size * 0.7);
  const p = ctx.createStereoPanner();
  p.pan.value = pan;
  osc.connect(g).connect(p).connect(b.out);
  osc.start(t);
  osc.stop(t + 1.5);
  noiseBurst(b, t, { type: 'lowpass', freq: 400 + (1 - size) * 900, gain: vel * 0.6, decay: 0.12 + size * 0.1, pan });
}

/** Rim click (the "ka" of taiko patterns) or wooden block. */
export function ka(b: Bus, t: number, vel = 0.4, pitch = 1800, pan = 0): void {
  const { ctx } = b;
  const osc = ctx.createOscillator();
  osc.frequency.value = pitch;
  const g = env(ctx, t, vel * 0.35, 0.001, 0.06);
  const p = ctx.createStereoPanner();
  p.pan.value = pan;
  osc.connect(g).connect(p).connect(b.out);
  osc.start(t);
  osc.stop(t + 0.12);
  noiseBurst(b, t, { type: 'bandpass', freq: pitch * 1.4, q: 6, gain: vel * 0.5, decay: 0.04, pan });
}

/** Temple bell / gong: inharmonic partials with long decays. */
export function gong(b: Bus, t: number, midi: number, vel = 0.5, length = 4): void {
  const { ctx } = b;
  const f = midiHz(midi);
  const partials: [number, number, number][] = [
    [1, 1, 1],
    [2.01, 0.5, 0.7],
    [2.76, 0.4, 0.5],
    [4.07, 0.25, 0.35],
    [5.43, 0.15, 0.25],
    [0.5, 0.3, 1.2],
  ];
  for (const [ratio, amp, dec] of partials) {
    const o = ctx.createOscillator();
    o.frequency.value = f * ratio;
    // Slow beating, like a big bell.
    o.detune.setValueAtTime(-4, t);
    o.detune.linearRampToValueAtTime(4, t + length);
    const g = env(ctx, t, vel * amp * 0.3, 0.005, length * dec);
    o.connect(g).connect(b.out);
    o.start(t);
    o.stop(t + length * dec + 0.1);
  }
  noiseBurst(b, t, { type: 'lowpass', freq: 600, gain: vel * 0.3, decay: 0.08 });
}

/** Small bright bell (wind chime, coins). */
export function bell(b: Bus, t: number, midi: number, vel = 0.3, pan = 0): void {
  const { ctx } = b;
  const f = midiHz(midi);
  const p = ctx.createStereoPanner();
  p.pan.value = pan;
  p.connect(b.out);
  for (const [ratio, amp, dec] of [[1, 1, 1.2], [2.4, 0.4, 0.6], [5.9, 0.2, 0.25]] as const) {
    const o = ctx.createOscillator();
    o.frequency.value = f * ratio;
    const g = env(ctx, t, vel * amp * 0.25, 0.002, dec);
    o.connect(g).connect(p);
    o.start(t);
    o.stop(t + dec + 0.05);
  }
}

/** Horagai: conch-shell horn, a rising call with a rough edge. */
export function horagai(b: Bus, t: number, midi: number, dur = 1.6, vel = 0.5): void {
  const { ctx } = b;
  const f = midiHz(midi);
  const o = ctx.createOscillator();
  o.type = 'sawtooth';
  o.frequency.setValueAtTime(f * 0.85, t);
  o.frequency.exponentialRampToValueAtTime(f, t + 0.3);
  o.frequency.setValueAtTime(f, t + dur * 0.7);
  o.frequency.exponentialRampToValueAtTime(f * 0.92, t + dur);
  const lfo = ctx.createOscillator();
  lfo.frequency.value = 6;
  const depth = ctx.createGain();
  depth.gain.value = f * 0.01;
  lfo.connect(depth).connect(o.frequency);
  const lp = ctx.createBiquadFilter();
  lp.type = 'lowpass';
  lp.frequency.setValueAtTime(400, t);
  lp.frequency.linearRampToValueAtTime(1300, t + 0.4);
  lp.frequency.linearRampToValueAtTime(700, t + dur);
  lp.Q.value = 4;
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(vel * 0.25, t + 0.2);
  g.gain.setValueAtTime(vel * 0.25, t + dur * 0.75);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(lp).connect(g).connect(b.out);
  for (const x of [o, lfo]) {
    x.start(t);
    x.stop(t + dur + 0.05);
  }
  noiseBurst(b, t, { type: 'bandpass', freq: f * 3, q: 2, gain: vel * 0.08, attack: 0.1, decay: dur });
}

// ---- Effects ------------------------------------------------------------------

export function footsteps(b: Bus, t: number, n = 4, vel = 0.4): void {
  for (let i = 0; i < n; i++) {
    const pan = (i % 2 ? 0.25 : -0.25) * (Math.random() + 0.5);
    noiseBurst(b, t + i * 0.16 + Math.random() * 0.03, { type: 'lowpass', freq: 500, gain: vel * (0.8 - i * 0.08), decay: 0.09, pan });
    noiseBurst(b, t + i * 0.16 + 0.01, { type: 'bandpass', freq: 2500, q: 2, gain: vel * 0.12, decay: 0.05, pan });
  }
}

export function waves(b: Bus, t: number, vel = 0.4): void {
  noiseBurst(b, t, { type: 'lowpass', freq: 700, gain: vel * 0.5, attack: 0.5, decay: 1.2, pan: -0.3 });
  noiseBurst(b, t + 0.6, { type: 'bandpass', freq: 1200, q: 0.7, gain: vel * 0.35, attack: 0.4, decay: 1.0, pan: 0.3 });
}

export function paper(b: Bus, t: number, vel = 0.35): void {
  noiseBurst(b, t, { type: 'highpass', freq: 2500, gain: vel * 0.4, attack: 0.04, decay: 0.16 });
  noiseBurst(b, t + 0.09, { type: 'bandpass', freq: 5000, q: 1, gain: vel * 0.25, attack: 0.02, decay: 0.1 });
}

export function armour(b: Bus, t: number, vel = 0.4): void {
  for (let i = 0; i < 5; i++) {
    const at = t + i * 0.05 + Math.random() * 0.03;
    bell(b, at, 88 + Math.floor(Math.random() * 6), vel * 0.35, Math.random() - 0.5);
    noiseBurst(b, at, { type: 'bandpass', freq: 3500, q: 4, gain: vel * 0.2, decay: 0.05 });
  }
  footsteps(b, t + 0.1, 2, vel * 0.7);
}

export function coins(b: Bus, t: number, vel = 0.4): void {
  const notes = [93, 96, 91, 98];
  notes.forEach((m, i) => bell(b, t + i * 0.07, m, vel * (1 - i * 0.15), (i % 2 ? 0.3 : -0.3)));
}

export function dice(b: Bus, t: number, vel = 0.4): void {
  for (let i = 0; i < 7; i++) {
    const at = t + i * 0.045 + Math.random() * 0.03 + (i > 4 ? 0.12 : 0);
    ka(b, at, vel * (1 - i * 0.1), 1100 + Math.random() * 900, Math.random() - 0.5);
  }
}

export function hammer(b: Bus, t: number, vel = 0.5): void {
  for (let i = 0; i < 3; i++) {
    ka(b, t + i * 0.22, vel, 650, -0.1);
    noiseBurst(b, t + i * 0.22, { type: 'lowpass', freq: 300, gain: vel * 0.5, decay: 0.1 });
  }
}
