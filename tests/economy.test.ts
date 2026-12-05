import { describe, expect, it } from 'vitest';
import {
  applyAction,
  createGame,
  defaultData as data,
  defaultDisband,
  harvestIncome,
  unitsAt,
  upkeepBill,
  type ClanId,
  type GameState,
} from '../src/engine';
import { ALL_CLANS, edit, newGame, passiveAction, playUntil } from './helpers';

/** The state just before the last action of Autumn, Year 1. */
function lastAutumnTurn(s: GameState): GameState {
  return playUntil(s, (x) => x.seasonIndex === 2 && x.round === 2 && x.turnIndex === x.order.length - 1);
}

describe('harvest', () => {
  const s = newGame();

  it('pays province income, plus trade for a ship in a trade zone next to an owned port', () => {
    expect(harvestIncome(s, 'oda', data)).toMatchObject({ rice: 2, money: 1, trade: [] }); // S4 isn't a trade zone
    expect(harvestIncome(s, 'mori', data)).toMatchObject({ rice: 2, money: 3, trade: [{ zone: 'S3', money: 2 }] });
    expect(harvestIncome(s, 'uesugi', data)).toMatchObject({ money: 3, trade: [{ zone: 'S9', money: 2 }] });
    expect(harvestIncome(s, 'shimazu', data)).toMatchObject({ money: 3, trade: [{ zone: 'S2', money: 2 }] });
  });

  it('is blockaded by an enemy ship, but not by an ally', () => {
    const blocked = edit(s, (x) => {
      x.seaZones.S3!.forces.oda = { ready: { ship: 1 }, routed: {} };
    });
    expect(harvestIncome(blocked, 'mori', data)).toMatchObject({ money: 1, blockaded: ['S3'] });
    const allied = edit(blocked, (x) => {
      x.clans.mori!.ally = 'oda';
      x.clans.oda!.ally = 'mori';
    });
    expect(harvestIncome(allied, 'mori', data).blockaded).toEqual([]);
  });

  it('pays alliance income (Tokugawa double)', () => {
    const allied = edit(s, (x) => {
      x.clans.oda!.ally = 'tokugawa';
      x.clans.tokugawa!.ally = 'oda';
    });
    expect(harvestIncome(allied, 'oda', data)).toMatchObject({ rice: 3, money: 2 });
    expect(harvestIncome(allied, 'tokugawa', data)).toMatchObject({ rice: 4, money: 3 });
  });

  it('scales by AI difficulty, rounding down', () => {
    const g = createGame({
      seed: 1,
      players: [
        { clan: 'mori', controller: 'ai', difficulty: 'easy' },
        { clan: 'oda', controller: 'ai', difficulty: 'hard' },
      ],
    });
    expect(harvestIncome(g, 'mori', data)).toMatchObject({ rice: 1, money: 2 }); // 2×0.75, 3×0.75
    expect(harvestIncome(g, 'oda', data)).toMatchObject({ rice: 2, money: 1 }); // 2×1.25, 1×1.25
  });

  it('happens at the end of Autumn, before Winter upkeep', () => {
    const before = lastAutumnTurn(newGame());
    const last = before.order[before.order.length - 1] as ClanId;
    const after = applyAction(before, passiveAction(before));
    expect(after).toMatchObject({ year: 2, seasonIndex: 0 });
    for (const id of ALL_CLANS) {
      const h = harvestIncome(before, id, data);
      const u = upkeepBill(before, id, data);
      const rest = id === last ? 1 : 0;
      expect(after.clans[id]?.rice).toBe(before.clans[id]!.rice + rest + h.rice - u.rice);
      expect(after.clans[id]?.money).toBe(before.clans[id]!.money + h.money - u.money);
    }
    const kinds = after.log.filter((l) => l.season === 'autumn' || l.season === 'winter').map((l) => l.text);
    expect(kinds.findIndex((t) => t === 'Harvest.')).toBeLessThan(kinds.findIndex((t) => t === 'Upkeep.'));
  });
});

describe('upkeep', () => {
  it('costs 1 rice per 2 land units (daimyo free) and 1 money per 2 ships, rounded up', () => {
    const s = newGame();
    expect(upkeepBill(s, 'oda', data)).toMatchObject({ landUnits: 5, ships: 1, rice: 3, money: 1 });
    expect(upkeepBill(s, 'takeda', data)).toMatchObject({ landUnits: 6, ships: 0, rice: 3, money: 0 });
  });

  describe('when a clan cannot pay', () => {
    // Oda starts the last Autumn turn broke: Harvest gives 2 rice + 1 money,
    // which pays for 4 land units and 2 ships. Oda has 5 land units → disband 1.
    let s = lastAutumnTurn(newGame(ALL_CLANS, 3));
    const last = s.order[s.order.length - 1] as ClanId;
    s = edit(s, (x) => {
      x.clans.oda!.rice = 0;
      x.clans.oda!.money = 0;
    });
    if (last === 'oda') throw new Error('pick a seed where Oda is not last in Autumn');
    const waiting = applyAction(s, passiveAction(s));

    it('waits on a disband decision for exactly the shortfall', () => {
      expect(waiting.step).toBe('winterTurmoil');
      expect(waiting.pending).toEqual([{ type: 'disband', clan: 'oda', landUnits: 1, ships: 0 }]);
    });

    it('rejects the wrong number of units, the daimyo, and other actions', () => {
      const bad = (removals: { location: string; unit: 'samurai' | 'ashigaru' | 'daimyo'; count: number }[]) =>
        applyAction(waiting, { type: 'disband', clan: 'oda', removals });
      expect(() => bad([{ location: 'owari', unit: 'ashigaru', count: 2 }])).toThrow(/exactly 1/);
      expect(() => bad([{ location: 'owari', unit: 'daimyo', count: 1 }])).toThrow(/can't be disbanded/);
      expect(() => applyAction(waiting, { type: 'rest', clan: 'oda' })).toThrow();
    });

    it('removes the chosen units, pays, and continues', () => {
      const done = applyAction(waiting, {
        type: 'disband',
        clan: 'oda',
        removals: [{ location: 'owari', unit: 'samurai', count: 1 }],
      });
      expect(unitsAt(done, 'owari', 'oda', 'samurai')).toBe(1);
      expect(done.clans.oda).toMatchObject({ rice: 0, money: 0 });
      expect(done).toMatchObject({ year: 2, seasonIndex: 0, turmoil: 1, step: 'actions' });
      expect(done.fallen).toEqual({}); // disbanded units don't go to the Fallen pile
    });

    it('defaults to the cheapest units', () => {
      expect(defaultDisband(waiting, data, 'oda')).toEqual([{ location: 'owari', unit: 'ashigaru', count: 1, routed: false }]);
    });
  });
});

describe('actions', () => {
  const s = newGame();
  const me = s.order[0] as ClanId;
  const home = data.clans[me].home;

  it('rest: +1 rice, ends the turn', () => {
    const t = applyAction(s, { type: 'rest', clan: me });
    expect(t.clans[me]?.rice).toBe(4);
    expect(t.turnIndex).toBe(1);
  });

  it('sell rice: 2 rice → 1 money, once per season, free', () => {
    const t = applyAction(s, { type: 'sellRice', clan: me, money: 1 });
    expect(t.clans[me]).toMatchObject({ rice: 1, money: 3 });
    expect(t.turnIndex).toBe(0);
    expect(() => applyAction(t, { type: 'sellRice', clan: me, money: 1 })).toThrow(/already/);
    expect(() => applyAction(s, { type: 'sellRice', clan: me, money: 2 })).toThrow(/Need 4 rice/);
    const nextSeason = playUntil(t, (x) => x.seasonIndex === 1);
    expect(nextSeason.clans[me]?.soldRiceThisSeason).toBe(false);
  });

  it('muster: up to fortify + 1 units at an owned castle, paying the cost', () => {
    const t = applyAction(s, { type: 'muster', clan: me, province: home, units: { ashigaru: 1, samurai: 1 } });
    expect(t.clans[me]).toMatchObject({ rice: 0, money: 2 });
    expect(unitsAt(t, home, me, 'samurai')).toBe(3);
    expect(unitsAt(t, home, me, 'ashigaru')).toBe(4);
    expect(t.turnIndex).toBe(1);
    expect(() =>
      applyAction(s, { type: 'muster', clan: me, province: home, units: { ashigaru: 3 } }),
    ).toThrow(/up to 2/);
    expect(() => applyAction(s, { type: 'muster', clan: me, province: home, units: { cavalry: 2 } })).toThrow(/Costs/);
    expect(() => applyAction(s, { type: 'muster', clan: me, province: home, units: { daimyo: 1 } })).toThrow(/can't be mustered/);
    expect(() => applyAction(s, { type: 'muster', clan: me, province: 'kyoto', units: { ashigaru: 1 } })).toThrow(/doesn't control/);
    expect(() => applyAction(s, { type: 'muster', clan: me, province: 'harima', units: { ashigaru: 1 } })).toThrow(/no castle/);
  });

  it('muster: arquebusiers need unlocking', () => {
    const rich = edit(s, (x) => {
      x.clans[me]!.money = 5;
    });
    expect(() => applyAction(rich, { type: 'muster', clan: me, province: home, units: { arquebusier: 1 } })).toThrow(/unlocked/);
    const unlocked = edit(rich, (x) => {
      x.clans[me]!.unlocked.push('arquebusier');
    });
    const t = applyAction(unlocked, { type: 'muster', clan: me, province: home, units: { arquebusier: 1 } });
    expect(t.clans[me]).toMatchObject({ rice: 1, money: 4 });
  });

  it('muster: ships appear in the port sea zone; no ships without a port', () => {
    const g = edit(newGame(['mori', 'takeda']), (x) => {
      x.clans.mori!.money = 4;
      x.clans.takeda!.money = 4;
    });
    const first = g.order[0] as ClanId;
    const second = g.order[1] as ClanId;
    const mori = first === 'mori' ? g : applyAction(g, { type: 'rest', clan: first });
    const t = applyAction(mori, { type: 'muster', clan: 'mori', province: 'aki', units: { ship: 1 } });
    expect(unitsAt(t, 'S3', 'mori', 'ship')).toBe(2);
    expect(t.clans.mori?.money).toBe(3); // Mōri passive: ships cost 1 less (2 → 1)
    const takedaTurn = second === 'takeda' ? applyAction(g, { type: 'rest', clan: first }) : g;
    expect(() => applyAction(takedaTurn, { type: 'muster', clan: 'takeda', province: 'shinano', units: { ship: 1 } })).toThrow(/no port/);
  });

  it('muster: respects piece limits', () => {
    const full = edit(s, (x) => {
      x.provinces[home]!.forces[me]!.ready.ashigaru = 10;
    });
    expect(() => applyAction(full, { type: 'muster', clan: me, province: home, units: { ashigaru: 1 } })).toThrow(/0 Ashigaru left/);
  });

  it('fortify: 3 money, up to level 3', () => {
    expect(() => applyAction(s, { type: 'fortify', clan: me, province: home })).toThrow(/costs 3/);
    const rich = edit(s, (x) => {
      x.clans[me]!.money = 10;
    });
    const t = applyAction(rich, { type: 'fortify', clan: me, province: home });
    expect(t.provinces[home]?.fortify).toBe(2);
    expect(t.clans[me]?.money).toBe(7);
    const maxed = edit(rich, (x) => {
      x.provinces[home]!.fortify = 3;
    });
    expect(() => applyAction(maxed, { type: 'fortify', clan: me, province: home })).toThrow(/already/);
  });
});

describe('purity and replay', () => {
  it('never mutates the input state', () => {
    const s = newGame();
    const snapshot = structuredClone(s);
    applyAction(s, { type: 'muster', clan: s.order[0] as ClanId, province: data.clans[s.order[0] as ClanId].home, units: { ashigaru: 1 } });
    expect(s).toEqual(snapshot);
  });

  it('replays to the same state from seed + actions', () => {
    const play = (seed: number) => {
      let s = newGame(ALL_CLANS, seed);
      const actions = [];
      while (s.step !== 'gameOver') {
        const a = passiveAction(s);
        actions.push(a);
        s = applyAction(s, a);
      }
      return { s, actions };
    };
    const a = play(42);
    let b = newGame(ALL_CLANS, 42);
    for (const act of a.actions) b = applyAction(b, act);
    expect(b).toEqual(a.s);
  });
});
