import { describe, expect, it } from 'vitest';
import { aiAction } from '../src/ai/ai';
import { applyAction, createGame, defaultData as data, type LogEntry } from '../src/engine';
import { battleCue, cueFor, cuesFor, MAX_CUES, type Cue } from '../src/ui/audio/cues';
import { degree } from '../src/ui/audio/music';
import { ALL_CLANS } from './helpers';

const entry = (text: string): LogEntry => ({ year: 1, season: 'spring', era: 1, text });

describe('audio cues', () => {
  it('every kind of real log line the cues rely on still exists', () => {
    let s = createGame({ seed: 5, players: ALL_CLANS.map((clan) => ({ clan, controller: 'ai' as const, difficulty: 'normal' as const })) }, data);
    while (s.step !== 'gameOver') s = applyAction(s, aiAction(s, data), data);
    const heard = new Set<Cue>(s.log.map((l) => cueFor(l.text, null)).filter((c): c is Cue => c !== null));
    for (const c of ['era', 'season', 'battle', 'dice', 'battleOver', 'capture', 'march', 'muster', 'card', 'event', 'victory'] as Cue[]) {
      expect(heard, c).toContain(c);
    }
  });

  it('reads specific lines', () => {
    expect(cueFor('Oda wins (shogunate): holds Kyoto when the game ends', 'Oda')).toBe('victory');
    expect(cueFor('Oda wins (shogunate): holds Kyoto when the game ends', 'Takeda')).toBe('defeat');
    expect(cueFor('— Summer, Year 2 (Era 1) —', null)).toBe('season');
    expect(cueFor('Uesugi fortifies Echigo to level 2.', null)).toBe('fortify');
    expect(cueFor('Mōri sells 2 rice for 1 money.', null)).toBe('coins');
    expect(cueFor('Takeda\'s daimyo is killed! He returns next Spring.', null)).toBe('daimyoKilled');
    expect(cueFor('Turmoil +1 (Winter): 3 → 4.', null)).toBeNull();
  });

  it('keeps only the most important few, without repeats', () => {
    const lines = ['Oda moves 2 samurai to Mino.', 'Oda moves 1 ashigaru to Ise.', 'Battle at Mino: Oda attacks with 2 samurai against Takeda.',
      'Attacker rolls 4 dice: …', 'Era 2 begins. Turmoil resets to 0 and the market is cleared.', 'Uesugi musters 1 samurai at Echigo for 2 rice.'];
    const cues = cuesFor(lines.map(entry), null);
    expect(cues).toEqual(['era', 'battle', 'dice']);
    expect(cues.length).toBeLessThanOrEqual(MAX_CUES);
  });

  it("swaps the neutral battle end for the player's own result", () => {
    expect(battleCue(['battleOver', 'capture'], true)).toEqual(['battleWon', 'capture']);
    expect(battleCue(['battleOver'], false)).toEqual(['battleLost']);
    expect(battleCue(['battleOver'], null)).toEqual(['battleOver']);
  });

  it('music stays in the in scale', () => {
    const pcs = new Set(Array.from({ length: 20 }, (_, i) => degree(i - 5) % 12));
    expect([...pcs].sort((a, b) => a - b)).toEqual([2, 3, 7, 9, 10]); // D Eb G A Bb
  });
});
