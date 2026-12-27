// The game's audio: one AudioContext, a music bus and an effects bus, and the
// player's settings (saved in localStorage). Browsers only allow sound after
// the player has clicked or pressed a key, so nothing starts before that.

import type { Cue } from './cues';
import { Music, type Mood } from './music';
import { armour, bell, coins, dice, footsteps, gong, hammer, horagai, ka, koto, makeBus, paper, shakuhachi, taiko, waves, type Bus } from './synth';
import { degree } from './music';

export interface AudioSettings {
  music: boolean;
  sfx: boolean;
  /** 0..1 */
  musicVolume: number;
  sfxVolume: number;
}

const KEY = 'tenka.audio.v1';
const DEFAULTS: AudioSettings = { music: true, sfx: true, musicVolume: 0.5, sfxVolume: 0.7 };

function loadSettings(): AudioSettings {
  try {
    return { ...DEFAULTS, ...(JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<AudioSettings>) };
  } catch {
    return { ...DEFAULTS };
  }
}

class GameAudio {
  settings = loadSettings();
  private ctx: AudioContext | null = null;
  private musicGain: GainNode | null = null;
  private sfxGain: GainNode | null = null;
  private musicBus: Bus | null = null;
  private sfxBus: Bus | null = null;
  private music: Music | null = null;
  private mood: Mood = 'peace';
  private listeners = new Set<() => void>();

  /** Call from a click or key handler (or any time after one). */
  unlock(): void {
    if (typeof window === 'undefined' || !('AudioContext' in window)) return;
    if (!this.ctx) {
      const ctx = new AudioContext();
      const master = ctx.createDynamicsCompressor();
      master.threshold.value = -14;
      master.ratio.value = 4;
      master.connect(ctx.destination);
      this.musicGain = ctx.createGain();
      this.sfxGain = ctx.createGain();
      this.musicGain.connect(master);
      this.sfxGain.connect(master);
      this.musicBus = makeBus(ctx, this.musicGain, 0.35);
      this.sfxBus = makeBus(ctx, this.sfxGain, 0.18);
      this.music = new Music(this.musicBus);
      this.music.mood = this.mood;
      this.ctx = ctx;
      this.applySettings();
    }
    if (this.ctx.state === 'suspended') void this.ctx.resume();
    this.syncMusic();
  }

  get unlocked(): boolean {
    return this.ctx !== null;
  }

  update(patch: Partial<AudioSettings>): void {
    this.settings = { ...this.settings, ...patch };
    try {
      localStorage.setItem(KEY, JSON.stringify(this.settings));
    } catch {
      // Settings just won't persist.
    }
    this.applySettings();
    this.syncMusic();
    for (const l of this.listeners) l();
  }

  subscribe(l: () => void): () => void {
    this.listeners.add(l);
    return () => this.listeners.delete(l);
  }

  setMood(m: Mood): void {
    this.mood = m;
    this.music?.setMood(m);
  }

  play(cue: Cue, delay = 0): void {
    const b = this.sfxBus;
    if (!b || !this.settings.sfx || this.ctx?.state !== 'running') return;
    const t = b.ctx.currentTime + 0.02 + delay;
    PLAYERS[cue](b, t);
  }

  playAll(cues: Cue[]): void {
    cues.forEach((c, i) => this.play(c, i * 0.35));
  }

  private ducked = false;

  /** Lowers the music while a voice is speaking (the chronicle read aloud). */
  duck(on: boolean): void {
    this.ducked = on;
    this.applySettings();
  }

  private applySettings(): void {
    if (!this.ctx || !this.musicGain || !this.sfxGain) return;
    const t = this.ctx.currentTime;
    // Squared for a more natural volume curve.
    this.musicGain.gain.setTargetAtTime((this.settings.music ? this.settings.musicVolume ** 2 * 0.9 : 0) * (this.ducked ? 0.25 : 1), t, 0.3);
    this.sfxGain.gain.setTargetAtTime(this.settings.sfx ? this.settings.sfxVolume ** 2 : 0, t, 0.05);
  }

  private syncMusic(): void {
    if (!this.music) return;
    if (this.settings.music && this.settings.musicVolume > 0) this.music.start();
    else this.music.stop();
  }
}

export const PLAYERS: Record<Cue, (b: Bus, t: number) => void> = {
  victory: (b, t) => {
    taiko(b, t, 0.9, 1);
    taiko(b, t + 0.3, 0.9, 1);
    horagai(b, t + 0.5, degree(7), 2.2, 0.6);
    [7, 9, 10, 12].forEach((d, i) => koto(b, t + 0.6 + i * 0.18, degree(d), 0.6));
    gong(b, t + 1.4, 50, 0.6, 7);
  },
  defeat: (b, t) => {
    gong(b, t, 38, 0.7, 8);
    shakuhachi(b, t + 0.8, degree(6), 2.4, 0.45);
    shakuhachi(b, t + 3.2, degree(5), 2.8, 0.35);
  },
  era: (b, t) => {
    gong(b, t, 43, 0.7, 8);
    taiko(b, t, 0.8, 1);
  },
  turmoilMax: (b, t) => {
    gong(b, t, 40, 0.6, 6);
    taiko(b, t + 0.5, 0.6, 1);
    taiko(b, t + 0.9, 0.6, 1);
  },
  season: (b, t) => {
    // Furin (wind chime).
    [86, 91, 89, 93].forEach((m, i) => bell(b, t + i * 0.13 + Math.random() * 0.05, m, 0.5, Math.random() - 0.5));
  },
  battle: (b, t) => {
    horagai(b, t, 57, 1.5, 0.55);
    taiko(b, t + 1.2, 0.8, 0.9);
    taiko(b, t + 1.45, 0.6, 0.6);
  },
  dice: (b, t) => dice(b, t, 1),
  battleWon: (b, t) => {
    taiko(b, t, 0.85, 0.9);
    taiko(b, t + 0.2, 0.85, 0.9);
    [7, 8, 10].forEach((d, i) => koto(b, t + 0.35 + i * 0.12, degree(d), 0.6));
    gong(b, t + 0.7, 62, 0.35, 3);
  },
  battleLost: (b, t) => {
    taiko(b, t, 0.7, 1);
    koto(b, t + 0.3, degree(2), 0.5);
    koto(b, t + 0.7, degree(1), 0.5);
    koto(b, t + 1.2, degree(0, 38), 0.6);
  },
  battleOver: (b, t) => {
    taiko(b, t, 0.6, 0.8);
    taiko(b, t + 0.25, 0.4, 0.5);
  },
  daimyoKilled: (b, t) => {
    gong(b, t, 36, 0.6, 7);
    shakuhachi(b, t + 0.4, degree(6), 2, 0.4);
  },
  capture: (b, t) => {
    ka(b, t, 0.6, 1300);
    ka(b, t + 0.12, 0.6, 1300);
    taiko(b, t + 0.25, 0.5, 0.4);
  },
  march: (b, t) => footsteps(b, t, 4, 1.3),
  sail: (b, t) => waves(b, t, 1.2),
  muster: (b, t) => armour(b, t, 0.9),
  fortify: (b, t) => hammer(b, t, 0.85),
  card: (b, t) => paper(b, t, 0.5),
  coins: (b, t) => coins(b, t, 0.45),
  alliance: (b, t) => {
    bell(b, t, 79, 0.35);
    bell(b, t + 0.25, 84, 0.35);
    koto(b, t + 0.1, degree(7), 0.45);
    koto(b, t + 0.35, degree(10), 0.45);
  },
  betrayal: (b, t) => {
    koto(b, t, degree(5), 0.6);
    koto(b, t + 0.02, degree(6), 0.6);
    taiko(b, t + 0.3, 0.7, 0.9);
  },
  event: (b, t) => {
    bell(b, t, 81, 0.45);
    koto(b, t + 0.15, degree(8), 0.55);
  },
  rest: (b, t) => koto(b, t, degree(5), 0.45, 0.1),
};

export const audio = new GameAudio();
