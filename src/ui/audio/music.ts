// Generative background music in the Japanese "in" scale (miyako-bushi):
// D, E-flat, G, A, B-flat. It never loops: each bar is made up as it plays.
//
//   peace  koto phrases over a low drone, long silences (ma), now and then a
//          shakuhachi line; slow
//   war    taiko patterns, a driving low koto ostinato and a louder
//          shakuhachi; faster

import { gong, ka, koto, shakuhachi, taiko, type Bus } from './synth';

export type Mood = 'peace' | 'war';

const ROOT = 50; // D3
const IN_SCALE = [0, 1, 5, 7, 8];

/** Scale degree (may be negative or past 4) to a MIDI note. */
export function degree(d: number, root = ROOT): number {
  const oct = Math.floor(d / IN_SCALE.length);
  const i = ((d % IN_SCALE.length) + IN_SCALE.length) % IN_SCALE.length;
  return root + oct * 12 + IN_SCALE[i]!;
}

const pick = <T,>(xs: readonly T[]): T => xs[Math.floor(Math.random() * xs.length)]!;

/** Rhythms for a 2-bar koto phrase, in eighth notes (1 = play, 0 = rest). */
const PEACE_RHYTHMS = [
  [1, 0, 0, 1, 1, 0, 1, 0, 1, 0, 0, 0, 0, 0, 0, 0],
  [1, 0, 1, 0, 1, 1, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0],
  [1, 1, 1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 0, 0],
  [0, 0, 1, 0, 1, 0, 1, 1, 1, 0, 0, 0, 0, 0, 0, 0],
  [1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 1, 0, 1, 0, 0, 0],
];

/** Taiko bar patterns: D = big drum, d = small drum, k = rim, . = rest. */
const WAR_DRUMS = ['D..kd.k.', 'D.d.D.kk', 'D..kD.dd', 'D.kdk.D.', 'DkdkD.dd'];

export class Music {
  private timer: number | null = null;
  private next = 0;
  private step = 0;
  private phrase: number[] = [];
  private phraseStart = 0;
  private phraseAt = 0;
  private melody = 7; // current scale degree of the koto line
  private ostinato: number[] = [0, 0, 1, 0, 0, 0, 2, 1];
  mood: Mood = 'peace';

  constructor(private bus: Bus) {}

  get running(): boolean {
    return this.timer !== null;
  }

  start(): void {
    if (this.timer !== null) return;
    this.reset(this.bus.ctx.currentTime + 0.1);
    this.timer = window.setInterval(() => this.schedule(), 40);
  }

  reset(at: number): void {
    this.next = at;
    this.step = 0;
    this.phrase = [];
    this.phraseAt = 0;
  }

  stop(): void {
    if (this.timer !== null) window.clearInterval(this.timer);
    this.timer = null;
  }

  setMood(m: Mood): void {
    if (m === this.mood) return;
    this.mood = m;
    // Start the new mood on a fresh bar, marked by a drum or bell.
    this.step = 0;
    this.phrase = [];
    this.phraseAt = 0;
    const t = Math.max(this.next, this.bus.ctx.currentTime + 0.05);
    if (m === 'war') taiko(this.bus, t, 0.6, 1);
    else gong(this.bus, t, 62, 0.25, 5);
  }

  private get eighth(): number {
    return this.mood === 'war' ? 60 / 104 / 2 : 60 / 66 / 2;
  }

  /** Schedules notes up to `until` seconds (default: just ahead of now). Also used to render offline. */
  schedule(until = this.bus.ctx.currentTime + 0.2): void {
    while (this.next < until) {
      if (this.mood === 'war') this.warStep(this.next, this.step);
      else this.peaceStep(this.next, this.step);
      this.next += this.eighth * (this.step % 2 ? 0.94 : 1.06); // a little swing, like a human player
      this.step++;
    }
  }

  private peaceStep(t: number, step: number): void {
    const b = this.bus;
    const bar = Math.floor(step / 8);
    const pos = step % 8;
    // Drone: the low string every bar or two.
    if (pos === 0 && (bar % 2 === 0 || Math.random() < 0.3)) {
      koto(b, t, degree(pick([0, 0, 0, -2, 3]), ROOT - 12), 0.5, -0.2);
      if (Math.random() < 0.4) koto(b, t + this.eighth * 0.5, degree(3, ROOT - 12), 0.3, -0.2);
    }
    // Koto phrases: two bars of melody, then one or two bars of silence.
    if (pos === 0 && bar >= this.phraseAt) {
      const play = bar % 3 !== 2 || Math.random() < 0.25;
      this.phrase = play ? pick(PEACE_RHYTHMS) : [];
      this.phraseStart = bar;
      this.phraseAt = bar + 3 + (Math.random() < 0.5 ? 1 : 0);
    }
    if (this.phrase[(bar - this.phraseStart) * 8 + pos]) {
      this.melody = Math.max(4, Math.min(12, this.melody + pick([-2, -1, -1, 0, 1, 1, 2])));
      koto(b, t, degree(this.melody), 0.35 + Math.random() * 0.25, 0.15);
      // Sometimes the octave or a fifth below rings with it.
      if (Math.random() < 0.15) koto(b, t + 0.01, degree(this.melody - 5), 0.2, 0.1);
    }
    // Shakuhachi: a long line every few bars.
    if (pos === 0 && bar % 4 === 1 && Math.random() < 0.6) {
      let d = pick([7, 8, 9, 10]);
      let at = t + this.eighth * pick([0, 2]);
      for (let n = 0, count = 2 + Math.floor(Math.random() * 2); n < count; n++) {
        const len = this.eighth * pick([4, 6, 8]);
        shakuhachi(b, at, degree(d), len * 1.05, 0.35);
        at += len;
        d += pick([-1, -1, 1, -2]);
      }
    }
    // Temple bell, rarely.
    if (step > 0 && pos === 0 && bar % 16 === 0) gong(b, t, ROOT + 12, 0.18, 6);
  }

  private warStep(t: number, step: number): void {
    const b = this.bus;
    const bar = Math.floor(step / 8);
    const pos = step % 8;
    if (pos === 0 && bar % 4 === 0) this.ostinato = pick([[0, 0, 1, 0, 0, 0, 2, 1], [0, 1, 0, 3, 0, 1, 2, 0], [0, 0, 3, 2, 0, 0, 1, 1]]);
    // Drums.
    const pattern = bar % 4 === 3 ? 'DdDdDkDD' : WAR_DRUMS[bar % WAR_DRUMS.length]!;
    const c = pattern[pos];
    if (c === 'D') taiko(b, t, 0.32, 0.85, -0.1);
    else if (c === 'd') taiko(b, t, 0.2, 0.3, 0.2);
    else if (c === 'k') ka(b, t, 0.2, 1600, 0.3);
    // Low koto ostinato.
    koto(b, t, degree(this.ostinato[pos]!, ROOT - 12), pos % 2 ? 0.15 : 0.22, -0.25);
    // Shakuhachi call, every other bar.
    if (pos === 0 && bar % 2 === 1) {
      const d = pick([7, 8, 9, 10, 11]);
      shakuhachi(b, t, degree(d), this.eighth * 3, 0.42);
      shakuhachi(b, t + this.eighth * 3, degree(d + pick([-1, 1, -2])), this.eighth * 5, 0.38);
    }
    // Koto flourishes.
    if (pos === 4 && Math.random() < 0.35) {
      for (let k = 0; k < 4; k++) koto(b, t + k * this.eighth * 0.5, degree(10 - k), 0.25, 0.2);
    }
  }
}
