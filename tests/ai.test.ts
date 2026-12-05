import { describe, expect, it } from 'vitest';
import { aiAction, endgameNear, PROFILES } from '../src/ai/ai';
import { applyAction, createGame, defaultData as data, validateAction, type Difficulty, type GameState } from '../src/engine';
import { ALL_CLANS, newGame } from './helpers';

/** Plays a whole game with every system on, checking each AI move is legal. */
function playOut(seed: number, levels: Difficulty[]): GameState {
  let s = createGame({ seed, players: ALL_CLANS.map((clan, i) => ({ clan, controller: 'ai' as const, difficulty: levels[i % levels.length] })) }, data);
  for (let n = 0; s.step !== 'gameOver'; n++) {
    if (n > 100_000) throw new Error('Game did not end');
    const a = aiAction(s, data);
    expect(validateAction(s, a, data), JSON.stringify(a)).toBeNull();
    s = applyAction(s, a, data);
  }
  return s;
}

describe('AI (M5)', () => {
  it('plays a full 6-clan game with cards and events using only legal moves', () => {
    const s = playOut(7, ['easy', 'normal', 'hard']);
    expect(s.winner).toBeTruthy();
    expect(s.nextBattleId).toBeGreaterThan(1);
  });

  it('is deterministic: the same seed gives the same game', () => {
    const a = playOut(3, ['normal']);
    const b = playOut(3, ['normal']);
    expect(b.winner).toEqual(a.winner);
    expect(b.log.length).toBe(a.log.length);
  });

  it('logs the reason for each AI move', () => {
    const s = playOut(11, ['hard']);
    expect(s.log.some((l) => / \(AI\): (attacks|expands|musters|rests)/.test(l.text))).toBe(true);
  });

  it('profiles get sharper with difficulty', () => {
    expect(PROFILES.easy.noise).toBeGreaterThan(PROFILES.normal.noise);
    expect(PROFILES.normal.noise).toBeGreaterThan(PROFILES.hard.noise);
    expect(PROFILES.hard.samples).toBeGreaterThan(PROFILES.normal.samples);
    expect(PROFILES.hard.endgame).toBe(true);
    expect(PROFILES.normal.endgame).toBe(false);
  });

  it('knows when the game is about to end', () => {
    const s = newGame();
    expect(endgameNear(s, data)).toBe(false);
    s.era = data.rules.game.eras;
    s.turmoil = data.rules.turmoil.max - 2;
    expect(endgameNear(s, data)).toBe(true);
    s.turmoil = 0;
    s.year = data.rules.game.yearCap;
    s.seasonIndex = 3;
    expect(endgameNear(s, data)).toBe(true);
  });

  it('answers pending decisions', () => {
    const s = createGame({ seed: 1, players: ALL_CLANS.map((clan) => ({ clan, controller: 'ai' as const, difficulty: 'normal' as const })) }, data);
    expect(s.pending[0]?.type).toBe('draftPick');
    const a = aiAction(s, data);
    expect(a.type).toBe('draftPick');
    expect(validateAction(s, a, data)).toBeNull();
  });
});
