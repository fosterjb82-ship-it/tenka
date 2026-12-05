import { describe, expect, it } from 'vitest';
import {
  applyAction,
  defaultData as data,
  defaultResponse,
  estimateBattle,
  poolRemaining,
  unitsAt,
  withRules,
  type Action,
  type GameState,
} from '../src/engine';
import { edit, finishSeason, lastBattleWinner, newGame, rig, settle, turnOf } from './helpers';

const base = newGame();
const oda = turnOf(base, 'oda');
const ARMY_ALL = { daimyo: 1, samurai: 2, ashigaru: 3 };
const attackMino: Action = { type: 'march', clan: 'oda', from: 'owari', to: 'mino', units: ARMY_ALL };
const attackMikawa: Action = { type: 'march', clan: 'oda', from: 'owari', to: 'mikawa', units: ARMY_ALL };

/** Answer decisions with defaults, but never stop on a given decision type. */
const settleExcept = (s: GameState, type: string) => settle(s, (x) => x.pending[0]?.type === type);

describe('battle against a neutral garrison', () => {
  it('asks adjacent clans for support (attacker side only), in turn order', () => {
    const t = applyAction(oda, attackMino);
    expect(t.step).toBe('battle');
    const supports = t.pending.filter((d) => d.type === 'support');
    const expected = oda.order.filter((c) => c === 'tokugawa' || c === 'takeda');
    expect(supports.map((d) => d.clan)).toEqual(expected);
    expect(supports[0]).toMatchObject({ sides: ['attacker'] });
    expect(() => applyAction(t, { type: 'support', clan: expected[0]!, side: 'defender' })).toThrow(/can't support the defender/);
  });

  it('on a win: the garrison is destroyed and Oda takes the castle (no turmoil for a neutral castle)', () => {
    const t = settle(rig(oda, attackMino, (x) => x.provinces.mino?.controller === 'oda'));
    expect(unitsAt(t, 'mino', 'neutral')).toBe(0);
    expect(unitsAt(t, 'mino', 'oda')).toBeGreaterThan(0);
    expect(t.log.some((l) => /Mino changed hands/.test(l.text))).toBe(false);
    expect(t).toMatchObject({ step: 'actions', battle: null, turnIndex: 1 });
    expect(t.fallen.oda ? Object.keys(t.fallen) : []).not.toContain('neutral');
  });

  it('on a loss: the army falls back routed to where it came from', () => {
    const one: Action = { type: 'march', clan: 'oda', from: 'owari', to: 'mino', units: { ashigaru: 1 } };
    const t = settle(rig(oda, one, (x) => lastBattleWinner(x) === 'defender' && unitsAt(x, 'owari', 'oda', 'ashigaru') === 3));
    expect(t.provinces.mino?.controller).toBe('neutral');
    expect(t.provinces.owari?.forces.oda?.routed).toEqual({ ashigaru: 1 });
    expect(t.turnIndex).toBe(1);
  });

  it("adds a supporter's dice, and routs the supporter in place if its side loses", () => {
    const t = applyAction(oda, { type: 'march', clan: 'oda', from: 'owari', to: 'mino', units: { samurai: 1 } });
    let x = t;
    while (x.pending[0]?.type === 'support') {
      const d = x.pending[0];
      x = applyAction(x, { type: 'support', clan: d.clan, side: d.clan === 'tokugawa' ? 'attacker' : null });
    }
    // No daimyo on either side, so the battle resolved as soon as support was declared.
    expect(x.log.some((l) => /Tokugawa supports the attacker with 3 ashigaru, 2 samurai/.test(l.text))).toBe(true);
    // 1 samurai + Tokugawa's 2 samurai and 3 ashigaru (a daimyo can't support).
    expect(x.log.some((l) => /^Attacker rolls 6 dice/.test(l.text))).toBe(true);

    const answer = (s: GameState) => {
      let y = s;
      while (y.pending[0]?.type === 'support') {
        const d = y.pending[0];
        y = applyAction(y, { type: 'support', clan: d.clan, side: d.clan === 'tokugawa' ? 'attacker' : null });
      }
      return settle(y);
    };
    let lost: GameState | null = null;
    for (let r = 1; r < 5000 && !lost; r++) {
      const y = answer(applyAction(edit(oda, (z) => void (z.rng = r)), { type: 'march', clan: 'oda', from: 'owari', to: 'mino', units: { samurai: 1 } }));
      if (lastBattleWinner(y) === 'defender') lost = y;
    }
    expect(lost).not.toBeNull();
    const tok = lost!.provinces.mikawa?.forces.tokugawa;
    expect(tok?.ready).toEqual({ daimyo: 1 }); // the daimyo didn't support, so isn't routed
    expect((tok?.routed.samurai ?? 0) + (tok?.routed.ashigaru ?? 0)).toBeGreaterThan(0);
  });
});

describe('battle between clans', () => {
  it("offers each side's daimyo one reroll of any of its dice", () => {
    const t = settleExcept(applyAction(oda, attackMikawa), 'reroll');
    expect(t.pending.map((d) => d.type === 'reroll' && [d.clan, d.side])).toEqual([
      ['oda', 'attacker'],
      ['tokugawa', 'defender'],
    ]);
    const before = t.battle!.dice.attacker.map((d) => d.face);
    expect(() => applyAction(t, { type: 'reroll', clan: 'oda', dice: [0, 0] })).toThrow(/distinct/);
    expect(() => applyAction(t, { type: 'reroll', clan: 'oda', dice: [99] })).toThrow(/distinct/);
    const u = applyAction(t, { type: 'reroll', clan: 'oda', dice: [] });
    expect(u.battle!.dice.attacker.map((d) => d.face)).toEqual(before);
    expect(u.pending[0]).toMatchObject({ type: 'reroll', clan: 'tokugawa' });
  });

  it('lets the owner choose casualties; the daimyo only falls last', () => {
    const t = settleExcept(
      rig(oda, attackMikawa, (x) => x.log.some((l) => /Casualties: \d+ on the defender, [1-4] on the attacker/.test(l.text))),
      'casualties',
    );
    const d = t.pending.find((p) => p.type === 'casualties' && p.side === 'attacker');
    expect(d).toBeDefined();
    if (t.pending[0] !== d) throw new Error('attacker casualties should come first');
    const n = (d as { count: number }).count;
    expect(() =>
      applyAction(t, { type: 'casualties', clan: 'oda', picks: [{ owner: 'oda', location: 'army', unit: 'daimyo', routed: false, count: 1 }] }),
    ).toThrow(n === 1 ? /last unit/ : /exactly/);
    expect(() =>
      applyAction(t, { type: 'casualties', clan: 'oda', picks: [{ owner: 'oda', location: 'army', unit: 'ashigaru', routed: false, count: n + 1 }] }),
    ).toThrow(/exactly/);
    const u = applyAction(t, { type: 'casualties', clan: 'oda', picks: [{ owner: 'oda', location: 'army', unit: 'samurai', routed: false, count: 1 }, ...(n > 1 ? [{ owner: 'oda' as const, location: 'army', unit: 'ashigaru' as const, routed: false, count: n - 1 }] : [])] });
    const samurai = unitsAt(u, 'owari', 'oda', 'samurai') + unitsAt(u, 'mikawa', 'oda', 'samurai') + (u.battle?.army.samurai ?? 0);
    expect(samurai).toBe(1);
    expect(u.fallen.oda?.samurai).toBe(1);
  });

  it('a beaten defender retreats, routed, to a province it holds or an empty one', () => {
    const t = settleExcept(
      rig(oda, attackMikawa, (x) => x.provinces.mikawa?.controller === 'oda' && x.log.some((l) => /Tokugawa retreats/.test(l.text))),
      'retreat',
    );
    const d = t.pending[0];
    expect(d).toMatchObject({ type: 'retreat', clan: 'tokugawa' });
    const options = (d as { options: string[] }).options;
    expect(options).toEqual(expect.arrayContaining(['ise', 'suruga', 'owari'])); // owari is empty: Oda marched out
    expect(options).not.toContain('mino'); // neutral garrison
    expect(options).not.toContain('totomi');
    expect(() => applyAction(t, { type: 'retreat', clan: 'tokugawa', to: 'mino' })).toThrow(/Can't retreat/);
    const u = settle(applyAction(t, { type: 'retreat', clan: 'tokugawa', to: 'suruga' }));
    expect(u.provinces.suruga?.forces.tokugawa?.ready).toEqual({});
    expect(unitsAt(u, 'suruga', 'tokugawa')).toBeGreaterThan(0);
    expect(u.provinces.suruga?.controller).toBe('tokugawa'); // last to occupy it alone
    expect(u.provinces.mikawa?.controller).toBe('oda');
    expect(u.turmoil).toBeGreaterThanOrEqual(1);
  });

  it('destroys routed defenders whose side loses, and units with nowhere to go', () => {
    const tosa = edit(turnOf(base, 'mori'), (x) => {
      x.provinces.tosa!.controller = 'tokugawa';
      x.provinces.tosa!.forces = { tokugawa: { ready: { ashigaru: 1 }, routed: { samurai: 1 } } };
    });
    const land: Action = { type: 'seaMarch', clan: 'mori', from: 'aki', path: ['S3'], to: 'tosa', units: { samurai: 2, ashigaru: 1 } };
    const t = settle(rig(tosa, land, (x) => x.provinces.tosa?.controller === 'mori'));
    expect(unitsAt(t, 'tosa', 'tokugawa')).toBe(0);
    expect(t.fallen.tokugawa).toMatchObject({ samurai: 1, ashigaru: 1 });
    expect(t.log.some((l) => /nowhere to retreat/.test(l.text))).toBe(true);
  });

  it('kills a daimyo left alone: turmoil +2, he returns next Spring', () => {
    const lonely = edit(oda, (x) => {
      x.provinces.mikawa!.forces.tokugawa = { ready: { daimyo: 1 }, routed: {} };
      x.provinces.totomi!.controller = 'tokugawa';
      x.provinces.totomi!.forces = {};
      x.provinces.suruga!.forces = { takeda: { ready: { ashigaru: 1 }, routed: {} } };
      x.provinces.suruga!.controller = 'takeda';
      x.provinces.ise!.forces = { mori: { ready: { ashigaru: 1 }, routed: {} } };
      x.provinces.ise!.controller = 'mori';
    });
    // Oda leaves 1 ashigaru home, so the beaten daimyo can't retreat there either.
    const attack: Action = { type: 'march', clan: 'oda', from: 'owari', to: 'mikawa', units: { daimyo: 1, samurai: 2, ashigaru: 2 } };
    const t = settle(rig(lonely, attack, (x) => x.clans.tokugawa!.daimyoAwaitingReturn));
    expect(t.log.some((l) => /Tokugawa's daimyo is killed/.test(l.text))).toBe(true);
    expect(t.turmoil).toBe(3); // daimyo +2, Mikawa changed hands +1
    // Mikawa is lost, so he returns at Tōtōmi next Spring.
    const spring = [finishSeason, finishSeason, finishSeason].reduce((x, f) => f(x), t);
    expect(spring).toMatchObject({ year: 2, seasonIndex: 0 });
    expect(unitsAt(spring, 'totomi', 'tokugawa', 'daimyo')).toBe(1);
    expect(spring.clans.tokugawa?.daimyoAwaitingReturn).toBe(false);
  });

  it('puts a clan with no castle left out of the race for Kyoto', () => {
    const t = edit(base, (x) => {
      x.clans.tokugawa!.daimyoAwaitingReturn = true;
      x.provinces.mikawa!.controller = 'oda';
      x.provinces.mikawa!.forces = {};
    });
    const spring = [finishSeason, finishSeason, finishSeason].reduce((x, f) => f(x), t);
    expect(spring.clans.tokugawa?.outOfKyotoRace).toBe(true);
  });

  it('breaks an alliance when attacking an ally: turmoil +2, no new alliance this era', () => {
    const allied = edit(oda, (x) => {
      x.clans.oda!.ally = 'tokugawa';
      x.clans.tokugawa!.ally = 'oda';
    });
    const t = applyAction(allied, attackMikawa);
    expect(t.clans.oda).toMatchObject({ ally: null, allianceBarredUntilEra: 2 });
    expect(t.clans.tokugawa?.ally).toBeNull();
    expect(t.turmoil).toBe(2);
    expect(t.log.some((l) => /Oda betrays Tokugawa/.test(l.text))).toBe(true);
  });
});

describe('rules toggles', () => {
  it('can make neutral castles count toward turmoil', () => {
    const loud = withRules(data, (r) => void (r.turmoil.neutralCastleCounts = true));
    const t = settle(rig(oda, attackMino, (x) => x.provinces.mino?.controller === 'oda', loud), undefined, loud);
    expect(t.log.some((l) => /Mino changed hands/.test(l.text))).toBe(true);
    expect(t.turmoil).toBeGreaterThanOrEqual(1);
  });
});

describe('Sea March into battle', () => {
  it('a beaten landing falls back, routed, to the province it sailed from', () => {
    const s = turnOf(base, 'mori');
    const land: Action = { type: 'seaMarch', clan: 'mori', from: 'aki', path: ['S3'], to: 'tosa', units: { ashigaru: 1 } };
    const t = settle(rig(s, land, (x) => lastBattleWinner(x) === 'defender' && unitsAt(x, 'aki', 'mori', 'ashigaru') === 3));
    expect(t.provinces.aki?.forces.mori?.routed).toEqual({ ashigaru: 1 });
    expect(t.provinces.tosa?.controller).toBe('neutral');
  });
});

describe('Fallen pile', () => {
  it('keeps fallen units out of the pool', () => {
    const s = edit(oda, (x) => {
      x.fallen.oda = { ashigaru: 5 };
    });
    expect(poolRemaining(s, 'oda', data).ashigaru).toBe(2); // 10 − 3 on board − 5 fallen
  });

  it('at 6 units: turmoil +1 and the pile empties back to the pools', () => {
    const s = edit(oda, (x) => {
      x.fallen.mori = { ashigaru: 5 };
    });
    const t = settle(rig(s, attackMino, (x) => x.log.some((l) => /Fallen pile reached/.test(l.text))));
    expect(t.log.some((l) => /Turmoil \+1 \(Fallen pile reached \d+\)/.test(l.text))).toBe(true);
    expect(t.fallen.mori).toBeUndefined();
  });
});

describe('odds estimate', () => {
  it('is a probability, favours bigger armies, and leaves the game untouched', () => {
    const snapshot = structuredClone(oda);
    const big = estimateBattle(oda, data, { attacker: 'oda', location: 'mino', army: ARMY_ALL });
    const small = estimateBattle(oda, data, { attacker: 'oda', location: 'mino', army: { ashigaru: 1 } });
    expect(big.samples).toBe(500);
    expect(big.attackerWins).toBeGreaterThan(small.attackerWins);
    expect(big.attackerWins).toBeGreaterThan(0.5);
    expect(small.attackerWins).toBeLessThan(0.3);
    expect(oda).toEqual(snapshot);
  });
});

describe('defaults', () => {
  it('answer every battle decision so whole games finish', () => {
    let s = oda;
    s = applyAction(s, attackMikawa);
    while (s.pending.length) s = applyAction(s, defaultResponse(s, data));
    expect(s).toMatchObject({ step: 'actions', battle: null });
  });
});
