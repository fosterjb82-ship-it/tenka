import { describe, expect, it } from 'vitest';
import { applyAction, defaultData as data, type ClanId, type GameState } from '../src/engine';
import { ALL_CLANS, edit, finishSeason, newGame, passiveAction, playUntil } from './helpers';

function rotated(s: GameState, first: number): ClanId[] {
  const n = s.seats.length;
  return Array.from({ length: n }, (_, i) => s.seats[(first + i) % n] as ClanId);
}

/** Give a clan Kyoto (clearing the neutral garrison). */
function giveKyoto(s: GameState, clan: ClanId): GameState {
  return edit(s, (x) => {
    x.provinces.kyoto!.controller = clan;
    x.provinces.kyoto!.forces = {};
  });
}

describe('turn structure', () => {
  it('gives each clan one action per month, 3 months per season', () => {
    let s = newGame();
    const order = [...s.order];
    for (let round = 0; round < 3; round++) {
      for (const clan of order) {
        expect(s.round).toBe(round);
        expect(s.order[s.turnIndex]).toBe(clan);
        s = applyAction(s, { type: 'rest', clan });
      }
    }
    expect(s.seasonIndex).toBe(1); // Summer
  });

  it('rejects actions out of turn', () => {
    const s = newGame();
    const notActive = s.order[1] as ClanId;
    expect(() => applyAction(s, { type: 'rest', clan: notActive })).toThrow(/turn/);
  });

  it('rotates the first player one seat clockwise each season', () => {
    let s = newGame();
    const first = s.firstSeat;
    expect(s.order).toEqual(rotated(s, first));
    s = finishSeason(s); // Summer
    expect(s.order).toEqual(rotated(s, first + 1));
    s = finishSeason(s); // Autumn
    expect(s.order).toEqual(rotated(s, first + 2));
    s = finishSeason(s); // Autumn → Winter (automatic) → Year 2 Spring
    expect(s).toMatchObject({ year: 2, seasonIndex: 0 });
    expect(s.order).toEqual(rotated(s, first + 4)); // Winter took a rotation too
  });

  it('lets the Kyoto holder choose to go first; the rest keep the rotated order', () => {
    let s = newGame();
    const nextFirst = (s.firstSeat + 1) % s.seats.length;
    const holder = s.seats[(nextFirst + 2) % s.seats.length] as ClanId;
    s = finishSeason(giveKyoto(s, holder), data);
    // finishSeason stops at the new season, so the decision is waiting.
    expect(s.pending).toEqual([{ type: 'kyotoFirst', clan: holder }]);
    expect(() => applyAction(s, { type: 'rest', clan: s.order[0] as ClanId })).toThrow(/kyotoFirst/);

    const yes = applyAction(s, { type: 'kyotoFirst', clan: holder, goFirst: true });
    expect(yes.order).toEqual([holder, ...rotated(s, nextFirst).filter((c) => c !== holder)]);
    expect(yes.step).toBe('actions');

    const no = applyAction(s, { type: 'kyotoFirst', clan: holder, goFirst: false });
    expect(no.order).toEqual(rotated(s, nextFirst));
  });

  it("doesn't ask the Kyoto holder when they already go first", () => {
    let s = newGame();
    const nextFirst = s.seats[(s.firstSeat + 1) % s.seats.length] as ClanId;
    s = finishSeason(giveKyoto(s, nextFirst));
    expect(s.pending).toEqual([]);
  });

  it('stands routed units up at the start of each season', () => {
    let s = edit(newGame(), (x) => {
      const f = x.provinces.owari!.forces.oda!;
      f.ready.samurai = 0;
      delete f.ready.samurai;
      f.routed.samurai = 2;
    });
    s = finishSeason(s);
    expect(s.provinces.owari?.forces.oda).toEqual({ ready: { daimyo: 1, samurai: 2, ashigaru: 3 }, routed: {} });
  });
});

describe('winter, eras and game end', () => {
  it('runs Winter without actions: turmoil +1 and the year advances', () => {
    let s = newGame();
    s = playUntil(s, (x) => x.year === 2);
    expect(s).toMatchObject({ year: 2, seasonIndex: 0, turmoil: 1, era: 1, step: 'actions' });
    expect(s.log.some((l) => l.season === 'winter' && /Upkeep/.test(l.text))).toBe(true);
  });

  it('ends the game at the end of Winter of Year 5', () => {
    const s = playUntil(newGame(), () => false);
    expect(s.step).toBe('gameOver');
    expect(s).toMatchObject({ year: 5, seasonIndex: 3 });
    expect(s.winner).not.toBeNull();
    expect(() => applyAction(s, { type: 'rest', clan: 'oda' })).toThrow(/over/);
  });

  it('ends the era when turmoil reaches the max (15), at the end of that season', () => {
    let s = edit(newGame(), (x) => {
      x.turmoil = 14;
    });
    s = playUntil(s, (x) => x.year === 2);
    expect(s).toMatchObject({ era: 2, turmoil: 0, eraEnding: false });
    expect(s.log.some((l) => /Era 2 begins/.test(l.text))).toBe(true);
  });

  it('finishes a non-Winter season before changing era', () => {
    let s = edit(newGame(), (x) => {
      x.turmoil = 15;
      x.eraEnding = true;
    });
    expect(s.era).toBe(1);
    s = finishSeason(s);
    expect(s).toMatchObject({ era: 2, seasonIndex: 1, turmoil: 0 });
  });

  it('ends the game when Era III ends; the Kyoto holder wins (Shogunate)', () => {
    let s = edit(giveKyoto(newGame(), 'mori'), (x) => {
      x.era = 3;
      x.turmoil = 14;
    });
    s = playUntil(s, () => false);
    expect(s).toMatchObject({ step: 'gameOver', year: 1, seasonIndex: 3 });
    expect(s.winner).toMatchObject({ clan: 'mori', type: 'shogunate' });
  });

  it('awards Domination at the end of the season: Kyoto + 12 other provinces', () => {
    const others = data.map.provinces
      .map((p) => p.id)
      .filter((id) => id !== 'kyoto' && !Object.values(data.clans).some((c) => c.home === id))
      .slice(0, 11);
    let s = edit(giveKyoto(newGame(), 'oda'), (x) => {
      for (const id of others) {
        x.provinces[id]!.controller = 'oda';
        x.provinces[id]!.forces = {};
      }
    });
    // Kyoto + Owari + 11 = Kyoto + 12 others.
    expect(applyAction(s, passiveAction(s)).winner).toBeNull();
    s = finishSeason(s);
    expect(s.step).toBe('gameOver');
    expect(s.winner).toMatchObject({ clan: 'oda', type: 'domination' });
    expect(s.seasonIndex).toBe(0);
  });

  it('breaks ties without Kyoto by provinces, then castles, then money', () => {
    const base = newGame(ALL_CLANS.slice(0, 3)); // oda, tokugawa, takeda: 1 province + 1 castle each
    const end = (f: (x: GameState) => void) => playUntil(edit(base, f), () => false).winner;

    // Provinces: Tokugawa has 2, even though Oda is far richer.
    expect(end((x) => {
      x.provinces.settsu!.controller = 'tokugawa';
      x.clans.oda!.money = 99;
    })).toMatchObject({ clan: 'tokugawa', type: 'provinces' });

    // Castles: both have 2 provinces; Takeda's second is a castle.
    expect(end((x) => {
      x.provinces.settsu!.controller = 'tokugawa';
      x.provinces.izumo!.controller = 'takeda';
      x.provinces.izumo!.forces = {};
      x.clans.tokugawa!.money = 99;
    })).toMatchObject({ clan: 'takeda' });

    // Money: provinces and castles tied.
    expect(end((x) => {
      x.clans.takeda!.money = 99;
    })).toMatchObject({ clan: 'takeda' });
  });
});
