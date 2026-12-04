import { describe, expect, it } from 'vitest';
import { daimyoDice, defaultData as data, dieResult, outcome, sideResult, unitDice, withRules, type Die } from '../src/engine';

const dice = (unit: Die['unit'], faces: number[]): Die[] => faces.map((face) => ({ owner: 'oda', unit, face }));

describe('dice', () => {
  it('reads faces by unit', () => {
    expect([1, 2, 3, 4, 5, 6].map((f) => dieResult(data, 'ashigaru', f))).toEqual(['guard', 'miss', 'miss', 'miss', 'hit', 'casualty']);
    expect([1, 2, 3, 4, 5, 6].map((f) => dieResult(data, 'samurai', f))).toEqual(['guard', 'miss', 'miss', 'hit', 'hit', 'casualty']);
    expect(dieResult(data, 'arquebusier', 5)).toBe('casualty');
    expect(dieResult(data, 'daimyo', 4)).toBe('hit'); // daimyo dice roll like samurai
  });

  it('counts dice per unit', () => {
    expect(unitDice(data, 'oda', 'cavalry', true)).toBe(2);
    expect(unitDice(data, 'oda', 'cavalry', false)).toBe(1);
    expect(unitDice(data, 'oda', 'ship', true)).toBe(1);
    expect(unitDice(data, 'mori', 'ship', false)).toBe(2);
    expect(unitDice(data, 'oda', 'daimyo', true)).toBe(0);
    expect(daimyoDice(data, 'oda')).toBe(2);
    expect(daimyoDice(data, 'uesugi')).toBe(3);
  });
});

describe('resolving a roll', () => {
  it('guards cancel casualties, which still score as hits', () => {
    expect(sideResult(data, { hits: 1, casualties: 2, guards: 0 }, 1, 0)).toEqual({ score: 3, kills: 1 });
    const strict = withRules(data, (r) => void (r.battle.guardCancelsScore = true));
    expect(sideResult(strict, { hits: 1, casualties: 2, guards: 0 }, 1, 0)).toEqual({ score: 2, kills: 1 });
  });

  it('castles cancel plain hits first, then casualties', () => {
    expect(sideResult(data, { hits: 2, casualties: 2, guards: 0 }, 0, 1)).toEqual({ score: 3, kills: 2 });
    expect(sideResult(data, { hits: 1, casualties: 2, guards: 0 }, 0, 2)).toEqual({ score: 1, kills: 1 });
  });

  it('gives ties to the defender', () => {
    const o = outcome(data, { attacker: dice('samurai', [4, 2]), defender: dice('samurai', [5, 3]) }, 0);
    expect(o.score).toEqual({ attacker: 1, defender: 1 });
    expect(o.winner).toBe('defender');
  });

  it('applies the castle only against the attacker', () => {
    const o = outcome(data, { attacker: dice('samurai', [4, 5]), defender: dice('samurai', [4]) }, 1);
    expect(o.score).toEqual({ attacker: 1, defender: 1 });
    expect(o.winner).toBe('defender');
  });
});
