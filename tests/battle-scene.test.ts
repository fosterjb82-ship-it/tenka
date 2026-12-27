import { describe, expect, it } from 'vitest';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { aiAction } from '../src/ai/ai';
import { applyAction, createGame, defaultData as data, type Battle, type GameState } from '../src/engine';
import { BattleField } from '../src/ui/BattleField';
import { holdsFor } from '../src/ui/useGame';
import { BattleSummary } from '../src/ui/Modals';
import { markRolled, resetDice } from '../src/ui/DiceRoll';
import { tacticImpact } from '../src/ui/tactics';
import { ALL_CLANS } from './helpers';

function battles(seed: number): { s: GameState; b: Battle }[] {
  let s = createGame({ seed, players: ALL_CLANS.map((clan) => ({ clan, controller: 'ai' as const, difficulty: 'normal' as const })) }, data);
  const out: { s: GameState; b: Battle }[] = [];
  for (let i = 0; i < 800 && s.step !== 'gameOver'; i++) {
    const n = applyAction(s, aiAction(s, data), data);
    if (n.lastBattle && n.lastBattle.id !== s.lastBattle?.id) out.push({ s: n, b: n.lastBattle });
    s = n;
  }
  return out;
}

describe('battle scene', () => {
  const all = battles(4);

  it('records who fought and who fell, clan by clan', () => {
    expect(all.length).toBeGreaterThan(5);
    for (const { b } of all) {
      expect(b.lineup?.some((f) => f.side === 'attacker' && f.owner === b.attacker && !f.support)).toBe(true);
      for (const s of b.supporters) expect(b.lineup?.some((f) => f.owner === s.clan && f.support && f.side === s.side)).toBe(true);
      const lost = Object.values(b.losses.attacker).concat(Object.values(b.losses.defender)).reduce((a, n) => a + (n ?? 0), 0);
      expect((b.fallen ?? []).reduce((a, f) => a + f.count, 0)).toBe(lost);
    }
  });

  it('draws one figure per unit, and marks the fallen', () => {
    const { s, b } = all.find(({ b }) => (b.fallen?.length ?? 0) > 0)!;
    const html = renderToStaticMarkup(createElement(BattleField, { game: s, data, b }));
    const units = b.lineup!.reduce((n, f) => n + Object.values(f.units).concat(Object.values(f.routed)).reduce((a, c) => a + (c ?? 0), 0), 0);
    expect(html.match(/class="bf-fig /g)?.length).toBe(units);
    expect(html.match(/bf-fall /g)?.length).toBe(b.fallen!.reduce((a, f) => a + f.count, 0));
    expect(html).toContain('wins');
    // Before the result: no fates, no winner.
    const before = renderToStaticMarkup(createElement(BattleField, { game: s, data, b: { ...b, outcome: null } }));
    expect(before).not.toContain('bf-fall');
    expect(before).not.toContain('wins');
  });

  it('pauses once for each battle, showing that battle (not the one before)', () => {
    for (const seed of [1, 2, 3]) {
      let s = createGame({ seed, players: ALL_CLANS.map((clan) => ({ clan, controller: 'ai' as const, difficulty: 'normal' as const })) }, data);
      let notes = 0;
      let held = 0;
      let last: { attacker: string; defender: string; place: string } | null = null;
      for (let i = 0; i < 1500 && s.step !== 'gameOver'; i++) {
        const n = applyAction(s, aiAction(s, data), data);
        for (const e of n.log.slice(s.log.length)) if (e.note?.kind === 'battle') { notes++; last = e.note; }
        for (const h of holdsFor(s, n)) {
          if (h.kind !== 'battle') continue;
          held++;
          expect([h.battle.attacker, h.battle.defender, h.battle.location]).toEqual([last!.attacker, last!.defender, last!.place]);
        }
        s = n;
      }
      expect(held).toBe(notes);
    }
  }, 60000);

  it('keeps the dice face down, and the result hidden, until they are rolled', () => {
    resetDice();
    const { s, b } = all.find(({ b }) => b.outcome && b.dice.attacker.length > 0)!;
    // Make the attacker the human player: their battle waits for a click.
    const game = { ...s, clans: { ...s.clans, [b.attacker]: { ...s.clans[b.attacker]!, controller: 'human' as const } } };
    const before = renderToStaticMarkup(createElement(BattleSummary, { game, data, b }));
    expect(before).toContain('face-down');
    expect(before).toContain('Roll the dice');
    expect(before).not.toContain('battle-result');
    expect(before).not.toContain('bf-stamp');
    markRolled(b.id);
    const after = renderToStaticMarkup(createElement(BattleSummary, { game, data, b }));
    expect(after).not.toContain('face-down');
    expect(after).toContain('battle-result');
    // Someone else's battle: no button, it rolls by itself.
    resetDice();
    const watching = renderToStaticMarkup(createElement(BattleSummary, { game: s, data, b }));
    expect(watching).not.toContain('Roll the dice');
    expect(watching).toContain('rolling');
  });

  it('says what each tactic card did in the battle', () => {
    let played = 0;
    for (const seed of [1, 2, 3, 4]) {
      for (const { b } of battles(seed)) {
        for (const side of ['attacker', 'defender'] as const) {
          if (!b.tactics[side]) continue;
          played++;
          const lines = tacticImpact(data, b, side);
          expect(lines.length, `${b.tactics[side]} said nothing`).toBeGreaterThan(0);
          if (b.cancelled.includes(side)) expect(lines[0]).toMatch(/^Cancelled/);
          expect(lines.join(' ')).not.toMatch(/undefined|NaN/);
        }
      }
    }
    expect(played).toBeGreaterThan(10);
  }, 60000);
});
