import { describe, expect, it } from 'vitest';
import { applyAction, clanState, defaultData as data, validateAction } from '../src/engine';
import { marchTargets } from '../src/ui/logic';
import { landHere, turnActions } from '../src/ui/turn';
import { fullGame, newGame } from './helpers';
import { aiAction } from '../src/ai/ai';

const byKind = (s: ReturnType<typeof newGame>) => Object.fromEntries(turnActions(s, data, s.order[s.turnIndex]!).map((a) => [a.kind, a]));

describe('guided action panel', () => {
  it('lists every action with a start and a reason when blocked', () => {
    const s = newGame();
    const a = byKind(s);
    expect(Object.keys(a)).toEqual(['march', 'seaMarch', 'sail', 'muster', 'fortify', 'alliance', 'rest']); // cards off: no Trade/Develop
    expect(a.march!.blocked).toBeNull();
    expect(a.rest!.blocked).toBeNull();
    for (const x of Object.values(a)) if (x.blocked) expect(x.options).toEqual([]);
  });

  it('every listed start really can do the action', () => {
    const s = fullGame();
    const clan = s.order[s.turnIndex]!;
    const a = byKind(s);
    for (const p of a.march!.options) expect(marchTargets(s, data, clan, p, landHere(s, clan, p)).length).toBeGreaterThan(0);
    for (const p of a.fortify!.options) expect(validateAction(s, { type: 'fortify', clan, province: p }, data)).toBeNull();
    for (const i of a.trade!.options) expect(validateAction(s, { type: 'trade', clan, index: Number(i) }, data)).toBeNull();
    for (const t of a.alliance!.options) expect(validateAction(s, { type: 'proposeAlliance', clan, target: t as never }, data)).toBeNull();
  });

  it('explains why an action is unavailable', () => {
    const s = newGame();
    const clan = s.order[s.turnIndex]!;
    clanState(s, clan).money = 0;
    const a = byKind(s);
    expect(a.fortify!.blocked).toMatch(/money/);
    expect(!!a.sail!.blocked).toBe(a.sail!.options.length === 0);
  });

  it('works through a whole game without errors', () => {
    let s = fullGame(['oda', 'takeda'], 3);
    let turns = 0;
    while (s.step !== 'gameOver' && turns < 60) {
      if (s.step === 'actions' && !s.pending.length) {
        const acts = turnActions(s, data, s.order[s.turnIndex]!);
        expect(acts.some((x) => !x.blocked)).toBe(true);
        turns++;
      }
      s = applyAction(s, aiAction(s, data), data);
    }
    expect(turns).toBe(60);
  });
});
