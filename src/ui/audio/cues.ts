// Which sound each new log line calls for. Pure, so it is unit-tested; the
// audio module plays the result.

import type { LogEntry } from '../../engine';

export type Cue =
  | 'victory' | 'defeat' | 'era' | 'season' | 'battle' | 'dice' | 'battleWon' | 'battleLost' | 'battleOver'
  | 'daimyoKilled' | 'capture' | 'march' | 'sail' | 'muster' | 'fortify' | 'card' | 'coins'
  | 'turmoilMax' | 'alliance' | 'betrayal' | 'event' | 'rest';

/** Higher plays first when many things happen at once. */
const PRIORITY: Record<Cue, number> = {
  victory: 100, defeat: 100, era: 90, turmoilMax: 80, daimyoKilled: 70, battleWon: 65, battleLost: 65,
  betrayal: 60, battle: 55, alliance: 50, battleOver: 45, capture: 40, season: 35, dice: 30, event: 25,
  fortify: 20, muster: 20, sail: 15, march: 15, card: 10, coins: 10, rest: 5,
};

/** At most this many cues per update, so instant AI turns don't turn into noise. */
export const MAX_CUES = 3;

/**
 * Cues for `entries` (the log lines added since the last update). `me` is the
 * human clan's display name, for win/lose sounds; null when watching.
 */
export function cuesFor(entries: LogEntry[], me: string | null): Cue[] {
  const found: Cue[] = [];
  for (const { text } of entries) {
    const c = cueFor(text, me);
    if (c && !found.includes(c)) found.push(c);
  }
  return found.sort((a, b) => PRIORITY[b] - PRIORITY[a]).slice(0, MAX_CUES);
}

export function cueFor(text: string, me: string | null): Cue | null {
  let m: RegExpExecArray | null;
  if ((m = /^(.+?) wins \((domination|shogunate|provinces)\)/.exec(text))) return me === null || m[1] === me ? 'victory' : 'defeat';
  if (/^Era \d+ (begins|ends)/.test(text)) return 'era';
  if (/^Turmoil has reached/.test(text)) return 'turmoilMax';
  if (/^— \w+, Year \d+/.test(text)) return 'season';
  if (/daimyo is killed/.test(text)) return 'daimyoKilled';
  // Won or lost is decided from the battle record (see battleCue); this is the neutral fallback.
  if (/ wins the battle/.test(text)) return 'battleOver';
  if (/^Battle at /.test(text)) return 'battle';
  if (/^(Attacker|Defender) rolls \d+ dice/.test(text) || /rerolls \d+/.test(text)) return 'dice';
  if (/ betrays /.test(text)) return 'betrayal';
  if (/ form an alliance/.test(text)) return 'alliance';
  if (/ takes control of /.test(text)) return 'capture';
  if (/^Event: /.test(text)) return 'event';
  if (/ fortifies /.test(text)) return 'fortify';
  if (/ musters /.test(text)) return 'muster';
  if (/ (sails from|ship\(s\) from)/.test(text)) return 'sail';
  if (/ moves .+ to /.test(text)) return 'march';
  if (/ (develops |reveals |takes .+ from the market)/.test(text)) return 'card';
  if (/ (sells .+ rice for|gains \d+ money|pays \d+ money)/.test(text)) return 'coins';
  if (/ rests \(/.test(text)) return 'rest';
  return null;
}

/** The human's own battle result, replacing the neutral battleOver cue. */
export function battleCue(cues: Cue[], won: boolean | null): Cue[] {
  if (won === null) return cues;
  const own: Cue = won ? 'battleWon' : 'battleLost';
  const rest = cues.filter((c) => c !== 'battleOver' && c !== own);
  return [own, ...rest].sort((a, b) => PRIORITY[b] - PRIORITY[a]).slice(0, MAX_CUES);
}
