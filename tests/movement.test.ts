import { describe, expect, it } from 'vitest';
import { applyAction, unitsAt, type GameState } from '../src/engine';
import { edit, newGame, turnOf } from './helpers';

const base = newGame();

describe('March', () => {
  const s = turnOf(base, 'oda');

  it('takes an empty province and ends the turn', () => {
    const t = applyAction(s, { type: 'march', clan: 'oda', from: 'owari', to: 'ise', units: { ashigaru: 1 } });
    expect(t.provinces.ise?.controller).toBe('oda');
    expect(unitsAt(t, 'ise', 'oda')).toBe(1);
    expect(unitsAt(t, 'owari', 'oda', 'ashigaru')).toBe(2);
    expect(t.turnIndex).toBe(1);
    expect(t.turmoil).toBe(0);
  });

  it('raises turmoil when an empty castle changes hands (Kyoto +2)', () => {
    const mino = edit(s, (x) => {
      x.provinces.mino!.controller = 'tokugawa';
      x.provinces.mino!.forces = {};
    });
    const t = applyAction(mino, { type: 'march', clan: 'oda', from: 'owari', to: 'mino', units: { samurai: 1 } });
    expect(t.provinces.mino?.controller).toBe('oda');
    expect(t.turmoil).toBe(1);

    const kyoto = edit(s, (x) => {
      x.provinces.ise!.forces = { oda: { ready: { samurai: 1 }, routed: {} } };
      x.provinces.ise!.controller = 'oda';
      x.provinces.kyoto!.forces = {};
      x.provinces.kyoto!.controller = 'tokugawa';
    });
    const k = applyAction(kyoto, { type: 'march', clan: 'oda', from: 'ise', to: 'kyoto', units: { samurai: 1 } });
    expect(k.provinces.kyoto?.controller).toBe('oda');
    expect(k.turmoil).toBe(2);
    // An empty castle last held by a neutral garrison doesn't count.
    const neutral = applyAction(edit(kyoto, (x) => void (x.provinces.kyoto!.controller = 'neutral')), { type: 'march', clan: 'oda', from: 'ise', to: 'kyoto', units: { samurai: 1 } });
    expect(neutral.turmoil).toBe(0);
  });

  it('rejects bad marches', () => {
    const m = (units: object, to = 'ise', from = 'owari') =>
      applyAction(s, { type: 'march', clan: 'oda', from, to, units } as never);
    expect(() => m({ ashigaru: 1 }, 'kyoto')).toThrow(/adjacent/);
    expect(() => m({ ashigaru: 4 })).toThrow(/3 ready ashigaru/);
    expect(() => m({ ship: 1 }, 'ise', 'owari')).toThrow(/can't march/);
    expect(() => m({})).toThrow(/at least one/);
    const routed = edit(s, (x) => {
      x.provinces.owari!.forces.oda = { ready: { daimyo: 1 }, routed: { samurai: 2, ashigaru: 3 } };
    });
    expect(() => applyAction(routed, { type: 'march', clan: 'oda', from: 'owari', to: 'ise', units: { samurai: 1 } })).toThrow(/0 ready/);
    expect(() => applyAction(s, { type: 'march', clan: 'oda', from: 'aki', to: 'iwami', units: { samurai: 1 } })).toThrow(/0 ready/);
  });

  it('reaches islands only by sea', () => {
    const t = turnOf(base, 'mori');
    expect(() => applyAction(t, { type: 'march', clan: 'mori', from: 'aki', to: 'tosa', units: { samurai: 1 } })).toThrow(/adjacent/);
  });
});

describe('Takeda cavalry', () => {
  const s = turnOf(base, 'takeda');

  it('may march 2 provinces through an empty one', () => {
    const t = applyAction(s, { type: 'march', clan: 'takeda', from: 'shinano', to: 'musashi', via: 'kai', units: { cavalry: 1 } });
    expect(t.provinces.musashi?.controller).toBe('takeda');
    expect(t.provinces.kai?.controller).toBeNull(); // passing through doesn't take it
  });

  it('only cavalry, only Takeda, only through empty or own provinces', () => {
    const m = (x: GameState, a: object) => applyAction(x, { type: 'march', ...a } as never);
    expect(() => m(s, { clan: 'takeda', from: 'shinano', to: 'musashi', via: 'kai', units: { cavalry: 1, samurai: 1 } })).toThrow(/Only cavalry/);
    expect(() => m(s, { clan: 'takeda', from: 'shinano', to: 'harima', via: 'kai', units: { cavalry: 1 } })).toThrow(/2 steps/);
    const blocked = edit(s, (x) => {
      x.provinces.kai!.forces.oda = { ready: { ashigaru: 1 }, routed: {} };
    });
    expect(() => m(blocked, { clan: 'takeda', from: 'shinano', to: 'musashi', via: 'kai', units: { cavalry: 1 } })).toThrow(/occupied/);
    const oda = edit(turnOf(base, 'oda'), (x) => {
      x.provinces.owari!.forces.oda!.ready.cavalry = 1;
    });
    expect(() => m(oda, { clan: 'oda', from: 'owari', to: 'kai', via: 'mino', units: { cavalry: 1 } })).toThrow(/Only Takeda/);
  });
});

describe('Sea March', () => {
  const s = turnOf(base, 'mori');
  const go = (x: GameState, path: string[], to: string, units: object) =>
    applyAction(x, { type: 'seaMarch', clan: 'mori', from: 'aki', path, to, units } as never);

  it('carries up to 3 units per ship in the first zone', () => {
    const t = go(s, ['S3'], 'settsu', { samurai: 2, ashigaru: 1 });
    expect(t.provinces.settsu?.controller).toBe('mori');
    expect(unitsAt(t, 'settsu', 'mori')).toBe(3);
    expect(unitsAt(t, 'S3', 'mori', 'ship')).toBe(1); // the ship stays put
    expect(() => go(s, ['S3'], 'settsu', { samurai: 2, ashigaru: 2 })).toThrow(/carry up to 3/);
  });

  it('needs your ship in every zone of a connected route', () => {
    expect(() => go(s, ['S10'], 'iwami', { samurai: 1 })).toThrow(/S10 has none/);
    expect(() => go(s, ['S3'], 'ise', { samurai: 1 })).toThrow(/isn't on S3/);
    const two = edit(s, (x) => {
      x.seaZones.S4!.forces.mori = { ready: { ship: 1 }, routed: {} };
    });
    expect(() => go(two, ['S3', 'S9'], 'sado', { samurai: 1 })).toThrow(/aren't adjacent/);
    const t = go(two, ['S3', 'S4'], 'suruga', { samurai: 1 });
    expect(t.provinces.suruga?.controller).toBe('mori');
  });
});

describe('Naval Move', () => {
  it('moves ships to an adjacent zone', () => {
    const s = turnOf(base, 'mori');
    const t = applyAction(s, { type: 'navalMove', clan: 'mori', from: 'S3', to: 'S10', ships: 1 });
    expect(unitsAt(t, 'S10', 'mori', 'ship')).toBe(1);
    expect(unitsAt(t, 'S3', 'mori', 'ship')).toBe(0);
    expect(() => applyAction(s, { type: 'navalMove', clan: 'mori', from: 'S3', to: 'S9', ships: 1 })).toThrow(/adjacent/);
    expect(() => applyAction(s, { type: 'navalMove', clan: 'mori', from: 'S3', to: 'S10', ships: 2 })).toThrow(/1 ready/);
  });

  it('starts a naval battle against enemy ships', () => {
    const s = turnOf(base, 'mori');
    // One ship a side: no choices to make, so the battle resolves within the action.
    const t = applyAction(s, { type: 'navalMove', clan: 'mori', from: 'S3', to: 'S4', ships: 1 });
    expect(t.log.some((l) => /Battle at Pacific Coast: Mōri attacks with 1 ship/.test(l.text))).toBe(true);
    expect(t).toMatchObject({ step: 'actions', battle: null, turnIndex: 1 });
    const moriShips = unitsAt(t, 'S4', 'mori', 'ship') + unitsAt(t, 'S3', 'mori', 'ship');
    expect(moriShips).toBeLessThanOrEqual(1);
  });

  it('lets clans share a zone (Oda and Tokugawa start in S4)', () => {
    expect(unitsAt(base, 'S4', 'oda', 'ship')).toBe(1);
    expect(unitsAt(base, 'S4', 'tokugawa', 'ship')).toBe(1);
  });
});
