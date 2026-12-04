import { describe, expect, it } from 'vitest';
import { createGame, defaultData as data, unitsAt, type ClanId } from '../src/engine';
import { ALL_CLANS, newGame } from './helpers';

describe('setup', () => {
  const s = newGame();

  it('gives each clan its home, army, resources and ship', () => {
    for (const id of ALL_CLANS) {
      const home = data.clans[id].home;
      expect(s.provinces[home]).toMatchObject({ controller: id, fortify: 1 });
      expect(s.provinces[home]?.forces[id]?.ready).toMatchObject({ daimyo: 1, samurai: 2, ashigaru: 3 });
      expect(s.clans[id]).toMatchObject({ rice: 3, money: 2 });
      const port = data.provinceById[home]?.port;
      if (port) expect(unitsAt(s, port, id, 'ship')).toBe(1);
    }
  });

  it('gives Takeda (no port) a cavalry instead of a ship', () => {
    expect(data.provinceById.shinano?.port).toBeNull();
    expect(unitsAt(s, 'shinano', 'takeda', 'cavalry')).toBe(1);
    expect(Object.values(s.seaZones).some((z) => z.forces.takeda)).toBe(false);
  });

  it('garrisons neutral castles (Kyoto with 3) and leaves other provinces empty', () => {
    expect(s.provinces.kyoto).toMatchObject({ controller: 'neutral', fortify: 1 });
    expect(unitsAt(s, 'kyoto', 'neutral', 'ashigaru')).toBe(3);
    expect(unitsAt(s, 'omi', 'neutral', 'ashigaru')).toBe(2);
    expect(s.provinces.harima).toEqual({ controller: null, fortify: 0, forces: {} });
  });

  it('starts at turmoil 0, Era I, Year 1, Spring, waiting on the first player', () => {
    expect(s).toMatchObject({ turmoil: 0, era: 1, year: 1, seasonIndex: 0, round: 0, turnIndex: 0, step: 'actions' });
    expect(s.order[0]).toBe(s.seats[s.firstSeat]);
  });

  it('turns unused clan homes into neutral castles with 3 ashigaru', () => {
    const two = newGame(['oda', 'mori']);
    expect(two.seats).toEqual(['oda', 'mori']);
    for (const home of ['mikawa', 'shinano', 'echigo', 'satsuma']) {
      expect(two.provinces[home]?.controller).toBe('neutral');
      expect(unitsAt(two, home, 'neutral', 'ashigaru')).toBe(3);
    }
    expect(Object.values(two.seaZones).some((z) => z.forces.tokugawa)).toBe(false);
  });

  it('keeps seat order fixed and picks the first player from the seed', () => {
    const firsts = new Set<ClanId>();
    for (let seed = 1; seed <= 30; seed++) {
      const g = newGame(ALL_CLANS, seed);
      expect(g.seats).toEqual(ALL_CLANS);
      firsts.add(g.order[0] as ClanId);
      expect(newGame(ALL_CLANS, seed)).toEqual(g);
    }
    expect(firsts.size).toBeGreaterThan(1);
  });

  it('sets the income multiplier from AI difficulty, and 1 for humans', () => {
    const g = createGame({
      seed: 1,
      players: [
        { clan: 'oda', controller: 'human', difficulty: 'hard' },
        { clan: 'mori', controller: 'ai', difficulty: 'easy' },
        { clan: 'uesugi', controller: 'ai', difficulty: 'hard' },
      ],
    });
    expect(g.clans.oda?.incomeMultiplier).toBe(1);
    expect(g.clans.mori?.incomeMultiplier).toBe(0.75);
    expect(g.clans.uesugi?.incomeMultiplier).toBe(1.25);
  });

  it('rejects bad configs', () => {
    expect(() => newGame(['oda'])).toThrow(/2–6/);
    expect(() => newGame(['oda', 'oda'])).toThrow(/once/);
    expect(() => createGame({ seed: 1.5, players: [{ clan: 'oda', controller: 'ai' }, { clan: 'mori', controller: 'ai' }] })).toThrow(/integer/);
  });

  it('is plain JSON (save/load round-trips)', () => {
    expect(JSON.parse(JSON.stringify(s))).toEqual(s);
  });
});
