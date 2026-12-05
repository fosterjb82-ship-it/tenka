import { describe, expect, it } from 'vitest';
import {
  agendaProgress,
  applyAction,
  defaultData as data,
  defaultResponse,
  harvestIncome,
  marketPrice,
  musterCost,
  unitsAt,
  upkeepBill,
  validateMap,
  type Action,
  type GameState,
} from '../src/engine';
import { ALL_CLANS, edit, finishSeason, fullGame, newGame, playUntil, rig, settle, turnOf } from './helpers';

const oda = turnOf(newGame(), 'oda');
const ARMY_ALL = { daimyo: 1, samurai: 2, ashigaru: 3 };
const attackMikawa: Action = { type: 'march', clan: 'oda', from: 'owari', to: 'mikawa', units: ARMY_ALL };
const attackMino: Action = { type: 'march', clan: 'oda', from: 'owari', to: 'mino', units: ARMY_ALL };

/** Answer decisions with defaults until one of `type` is waiting (or none are left). */
const settleTo = (s: GameState, type: string) => settle(s, (x) => x.pending[0]?.type === type);
const hand = (s: GameState, clan: 'oda' | 'tokugawa', cards: string[]) => edit(s, (x) => void (x.clans[clan]!.hand = cards));

describe('card data', () => {
  it('has 48 cards in Eras I and II and 49 in Era III, split 25/12/11 (+ Lightning Strike)', () => {
    for (const era of [1, 2, 3]) {
      const deck = data.eraDecks[era]!;
      const of = (type: string) => deck.filter((id) => data.cards[id]?.type === type).length;
      expect(deck.length).toBe(era === 3 ? 49 : 48);
      expect([of('tactic'), of('agenda'), of('upgrade')]).toEqual([era === 3 ? 26 : 25, 12, 11]);
    }
  });

  it('gives every clan one clan card per era, and every season 8 events', () => {
    expect(validateMap(data)).toEqual([]);
    for (const c of ALL_CLANS) expect(data.clans[c].clanCards.map((id) => data.cards[id]?.era)).toEqual([1, 2, 3]);
    for (const season of data.rules.seasons) expect(data.eventDecks[season]).toHaveLength(8);
  });

  it('names only real provinces and sea zones in events', () => {
    for (const e of Object.values(data.events)) {
      for (const fx of e.effects) {
        for (const p of [...(fx.provinces ?? []), ...(fx.province ? [fx.province] : [])]) expect(data.provinceById[p], `${e.id}: ${p}`).toBeDefined();
        for (const z of fx.zones ?? []) expect(data.seaZoneById[z], `${e.id}: ${z}`).toBeDefined();
      }
    }
  });
});

describe('draft', () => {
  const start = newGame(ALL_CLANS, 1, data, {});

  it('deals 8 cards to each clan and asks every clan for a pick', () => {
    expect(start.step).toBe('draft');
    expect(start.pending.map((d) => d.type)).toEqual(Array(6).fill('draftPick'));
    for (const c of ALL_CLANS) expect(start.draft?.packets[c]).toHaveLength(8);
  });

  it('applies the picks together, then passes the packets left (to the next seat) in Era I', () => {
    let s = start;
    const picked: Record<string, string> = {};
    for (const c of ALL_CLANS) {
      picked[c] = s.draft!.packets[c]![0]!;
      s = applyAction(s, { type: 'draftPick', clan: c, card: picked[c]! });
    }
    for (const c of ALL_CLANS) expect(s.clans[c]?.hand).toEqual([picked[c]]);
    const odaRest = [...start.draft!.packets.oda!];
    odaRest.splice(odaRest.indexOf(picked.oda!), 1);
    expect(s.draft?.packets.tokugawa).toEqual(odaRest);
    expect(() => applyAction(s, { type: 'draftPick', clan: 'oda', card: 'not_a_card' })).toThrow(/isn't in your packet/);
  });

  it('ends with 6 kept + the clan card, leftovers in the market at 3 money', () => {
    const s = fullGame();
    expect(s.step).toBe('actions');
    for (const c of ALL_CLANS) {
      expect(s.clans[c]?.hand).toHaveLength(7);
      expect(s.clans[c]?.hand).toContain(data.clans[c].clanCards[0]);
    }
    expect(s.market).toHaveLength(6);
    expect(s.market.every((m) => m.price === 3)).toBe(true);
    const two = fullGame(['oda', 'mori']);
    expect(two.market).toHaveLength(4); // 2 × 8 dealt − 2 × 6 kept
  });
});

describe('market and Trade', () => {
  const m = edit(oda, (x) => {
    x.options.cards = true;
    x.market = [{ card: 'spear_wall_1', price: 3 }, { card: 'mint_1', price: 3 }];
    x.clans.oda!.money = 5;
  });

  it('Oda pays 1 less, the Settsu holder 1 less again, never below 1', () => {
    expect(marketPrice(m, 'tokugawa', 0, data)).toBe(3);
    expect(marketPrice(m, 'oda', 0, data)).toBe(2);
    const sakai = edit(m, (x) => void (x.provinces.settsu!.controller = 'oda'));
    expect(marketPrice(sakai, 'oda', 0, data)).toBe(1);
    const guilds = edit(sakai, (x) => void (x.mods.season.marketDiscount = 1));
    expect(marketPrice(guilds, 'oda', 0, data)).toBe(1);
  });

  it('buying takes the card and ends the turn', () => {
    const t = applyAction(m, { type: 'trade', clan: 'oda', index: 1 });
    expect(t.clans.oda?.hand).toEqual(['mint_1']);
    expect(t.clans.oda?.money).toBe(3);
    expect(t.market.map((x) => x.card)).toEqual(['spear_wall_1']);
    expect(t.turnIndex).toBe(1);
  });

  it('unbought cards drop 1 per season, to a minimum of 1', () => {
    let s = finishSeason(m);
    expect(s.market.map((x) => x.price)).toEqual([2, 2]);
    s = finishSeason(finishSeason(s));
    expect(s.market.map((x) => x.price)).toEqual([1, 1]);
  });

  it('is closed in games without cards', () => {
    expect(() => applyAction(edit(m, (x) => void (x.options.cards = false)), { type: 'trade', clan: 'oda', index: 0 })).toThrow(/without cards/);
  });
});

describe('upgrades (Develop)', () => {
  const dev = (cards: string[], money = 5) =>
    edit(oda, (x) => {
      x.options.cards = true;
      x.clans.oda!.hand = cards;
      x.clans.oda!.money = money;
    });

  it('pays the cost, puts the card in play and ends the turn', () => {
    const t = applyAction(dev(['granary_1']), { type: 'develop', clan: 'oda', card: 'granary_1' });
    expect(t.clans.oda).toMatchObject({ hand: [], upgrades: ['granary_1'], money: 3 });
    expect(t.turnIndex).toBe(1);
    expect(() => applyAction(dev(['mint_1'], 2), { type: 'develop', clan: 'oda', card: 'mint_1' })).toThrow(/costs 3 money/);
    expect(() => applyAction(dev(['spear_wall_1']), { type: 'develop', clan: 'oda', card: 'spear_wall_1' })).toThrow(/isn't an upgrade/);
  });

  it('Granary cuts upkeep, Mint adds Harvest money, Training Grounds cheapens samurai', () => {
    const base = edit(oda, (x) => void (x.clans.oda!.upgrades = []));
    const up = edit(oda, (x) => void (x.clans.oda!.upgrades = ['granary_2', 'mint_2', 'training_grounds_1']));
    expect(upkeepBill(up, 'oda', data).rice).toBe(upkeepBill(base, 'oda', data).rice - 2);
    expect(harvestIncome(up, 'oda', data).money).toBe(harvestIncome(base, 'oda', data).money + 2);
    expect(musterCost(up, data, 'oda', { samurai: 2 })).toEqual({ rice: 2, money: 0 });
  });

  it('Arquebus Corps unlocks arquebusiers', () => {
    const t = applyAction(dev(['arquebus_corps_2']), { type: 'develop', clan: 'oda', card: 'arquebus_corps_2' });
    expect(t.clans.oda?.unlocked).toContain('arquebusier');
  });
});

describe('agendas', () => {
  const castles = data.map.provinces.filter((p) => p.castle && !p.home && p.id !== 'kyoto').slice(0, 2).map((p) => p.id);
  const lord = edit(oda, (x) => {
    x.options.cards = true;
    x.clans.oda!.hand = ['castle_lord_1', 'merchant_prince_1'];
    for (const p of castles) x.provinces[p]!.controller = 'oda';
  });

  it('pays out when the condition holds, as a free action', () => {
    expect(agendaProgress(lord, data, 'oda', 'castle_lord_1')).toEqual({ have: 3, need: 3, met: true });
    const t = applyAction(lord, { type: 'playAgenda', clan: 'oda', card: 'castle_lord_1', province: 'owari' });
    expect(unitsAt(t, 'owari', 'oda', 'samurai')).toBe(4);
    expect(t.clans.oda?.hand).toEqual(['merchant_prince_1']);
    expect(t.turnIndex).toBe(lord.turnIndex); // still Oda's turn
  });

  it('refuses an unmet agenda or a missing choice', () => {
    expect(() => applyAction(lord, { type: 'playAgenda', clan: 'oda', card: 'merchant_prince_1' })).toThrow(/isn't met/);
    expect(() => applyAction(lord, { type: 'playAgenda', clan: 'oda', card: 'castle_lord_1' })).toThrow(/Choose one of your castles/);
  });

  it('Proven in Battle counts battles won this era', () => {
    const won = edit(lord, (x) => {
      x.clans.oda!.hand = ['proven_in_battle_1'];
      x.turmoil = 4;
    });
    expect(() => applyAction(won, { type: 'playAgenda', clan: 'oda', card: 'proven_in_battle_1' })).toThrow(/isn't met/);
    const t = applyAction(edit(won, (x) => void (x.clans.oda!.battlesWon = 2)), { type: 'playAgenda', clan: 'oda', card: 'proven_in_battle_1' });
    expect(t.turmoil).toBe(3);
    expect(t.clans.oda?.money).toBe(lord.clans.oda!.money + 2);
  });

  it('a battle win is counted for the winner', () => {
    const t = settle(rig(oda, attackMino, (x) => x.provinces.mino?.controller === 'oda'));
    expect(t.clans.oda?.battlesWon).toBe(1);
  });
});

describe('tactics in battle', () => {
  it('asks attacker and defender (in that order) after support, face down, and spends the card', () => {
    const s = hand(hand(oda, 'oda', ['spear_wall_1']), 'tokugawa', ['fierce_assault_1', 'spear_wall_2']);
    let t = settleTo(applyAction(s, attackMikawa), 'tactic');
    expect(t.pending.filter((d) => d.type === 'tactic').map((d) => d.clan)).toEqual(['oda', 'tokugawa']);
    t = applyAction(t, { type: 'tactic', clan: 'oda', card: 'spear_wall_1' });
    expect(t.clans.oda?.hand).toEqual([]);
    // Fierce Assault is attacker-only: the defender can't play it.
    expect(() => applyAction(t, { type: 'tactic', clan: 'tokugawa', card: 'fierce_assault_1' })).toThrow(/can't be played/);
    t = applyAction(t, { type: 'tactic', clan: 'tokugawa', card: 'spear_wall_2' });
    expect(t.log.some((l) => /^Attacker reveals Spear Wall/.test(l.text))).toBe(true);
    expect(t.log.some((l) => /^Defender reveals Spear Wall/.test(l.text))).toBe(true);
  });

  it('skips the question for a clan with no playable tactic', () => {
    const t = settleTo(applyAction(hand(oda, 'oda', ['hold_the_castle_1']), attackMikawa), 'tactic');
    expect(t.pending.some((d) => d.type === 'tactic')).toBe(false);
  });

  it('Fierce Assault adds attacker dice', () => {
    const plain = settleTo(applyAction(oda, attackMino), 'reroll');
    const fierce = settleTo(applyAction(hand(oda, 'oda', ['fierce_assault_3']), attackMino), 'reroll');
    const n = (s: GameState) => Number(/^Attacker rolls (\d+) dice/.exec(s.log.find((l) => /^Attacker rolls/.test(l.text))!.text)![1]);
    expect(n(fierce)).toBe(n(plain) + 3);
  });

  it('Okehazama cancels the defender’s tactic', () => {
    const s = hand(hand(oda, 'oda', ['okehazama']), 'tokugawa', ['spear_wall_3']);
    const t = settleTo(applyAction(s, attackMikawa), 'reroll');
    expect(t.battle?.cancelled).toEqual(['defender']);
    expect(t.log.some((l) => l.text === 'Spear Wall is cancelled.')).toBe(true);
  });

  it('Lightning Strike: a beaten defender is destroyed instead of retreating', () => {
    const s = hand(oda, 'oda', ['lightning_strike_3']);
    const t = settle(rig(s, attackMikawa, (x) => x.provinces.mikawa?.controller === 'oda'));
    expect(t.lastBattle?.tactics.attacker).toBe('lightning_strike_3');
    expect(t.log.some((l) => /Tokugawa retreats/.test(l.text))).toBe(false);
    expect(t.clans.tokugawa?.daimyoAwaitingReturn).toBe(true);
  });

  it('Ordered Retreat: a beaten defender leaves standing', () => {
    const s = hand(oda, 'tokugawa', ['ordered_retreat_1']);
    const t = settle(rig(s, attackMikawa, (x) => x.provinces.mikawa?.controller === 'oda' && x.log.some((l) => /retreats in good order/.test(l.text))));
    const to = Object.keys(t.provinces).find((p) => p !== 'mikawa' && unitsAt(t, p, 'tokugawa') > 0)!;
    expect(t.provinces[to]?.forces.tokugawa?.routed).toEqual({});
  });
});

describe('Ordered Retreat with nowhere to go', () => {
  it('destroys the routed units too, so no clans share the province', () => {
    // Tokugawa holds Mikawa with routed units only, and every neighbour is blocked.
    const s = edit(hand(oda, 'tokugawa', ['ordered_retreat_1']), (x) => {
      x.provinces.mikawa!.forces.tokugawa = { ready: {}, routed: { samurai: 3, ashigaru: 3 } };
      for (const n of data.provinceById.mikawa!.neighbors) {
        if (n === 'owari') continue;
        x.provinces[n]!.forces = { neutral: { ready: { ashigaru: 1 }, routed: {} } };
        x.provinces[n]!.controller = 'neutral';
      }
    });
    // The daimyo stays in Owari, so Tokugawa can't retreat there either.
    const attack: Action = { type: 'march', clan: 'oda', from: 'owari', to: 'mikawa', units: { samurai: 2, ashigaru: 3 } };
    const t = settle(rig(s, attack, (x) => x.provinces.mikawa?.controller === 'oda' && x.log.some((l) => /Tokugawa has nowhere to retreat/.test(l.text))));
    expect(unitsAt(t, 'mikawa', 'tokugawa')).toBe(0);
  });
});

describe('events', () => {
  const withEvents = newGame(ALL_CLANS, 1, data, { cards: false, events: true });
  const nextSummer = (id: string) => finishSeason(edit(withEvents, (x) => void (x.events.decks.summer = [id])));

  it('draws one event per season and reshuffles an empty deck', () => {
    expect(withEvents.events.current).not.toBeNull();
    expect(withEvents.events.decks.spring).toHaveLength(7);
    const s = finishSeason(edit(withEvents, (x) => {
      x.events.decks.summer = [];
      x.events.discards.summer = ['typhoon'];
    }));
    expect(s.events.current).toBe('typhoon');
  });

  it('Typhoon routs ships in S1, S4, S5 and stops Naval Moves', () => {
    const s = nextSummer('typhoon');
    expect(s.seaZones.S4?.forces.oda?.routed.ship).toBe(1);
    const t = edit(turnOf(s, 'mori'), () => {});
    expect(() => applyAction(t, { type: 'navalMove', clan: 'mori', from: 'S3', to: 'S2', ships: 1 })).toThrow(/Typhoon/);
  });

  it('Spring Floods closes Mino, Owari and Ise to marching', () => {
    const s = turnOf(nextSummer('spring_floods'), 'oda');
    expect(() => applyAction(s, { type: 'march', clan: 'oda', from: 'owari', to: 'mino', units: { ashigaru: 1 } })).toThrow(/No March into Mino/);
  });

  it('Summer Festival gives every clan 1 rice', () => {
    let prev = edit(withEvents, (x) => void (x.events.decks.summer = ['summer_festival']));
    let s = prev;
    while (s.seasonIndex === 0) {
      prev = s;
      s = applyAction(s, s.pending.length ? { type: 'kyotoFirst', clan: s.pending[0]!.clan, goFirst: false } : { type: 'rest', clan: s.order[s.turnIndex]! });
    }
    const lastActor = prev.order[prev.turnIndex];
    for (const c of ALL_CLANS) expect(s.clans[c]!.rice - prev.clans[c]!.rice).toBe(c === lastActor ? 2 : 1);
  });

  it('Harvest events change rice; Peasant Levy makes 2 ashigaru free', () => {
    const rains = edit(oda, (x) => void (x.mods.harvest.riceProvinceBonus = 1));
    expect(harvestIncome(rains, 'oda', data).eventRice).toBe(1); // Owari
    const frost = edit(oda, (x) => void (x.mods.harvest.ricePenalty = 1));
    expect(harvestIncome(frost, 'oda', data).rice).toBe(harvestIncome(oda, 'oda', data).rice - 1);
    const levy = edit(oda, (x) => void (x.mods.season.peasantLevy = 2));
    expect(musterCost(levy, data, 'oda', { ashigaru: 2 }).rice).toBe(0);
    expect(musterCost(levy, data, 'oda', { ashigaru: 3 }).rice).toBe(1);
  });
});

describe('era change', () => {
  const ending = edit(fullGame(['oda', 'tokugawa', 'takeda']), (x) => {
    x.turmoil = 15;
    x.eraEnding = true;
  });

  it('each clan keeps one card, then turmoil resets, the market clears, and the next draft runs', () => {
    let s = finishSeason(ending);
    expect(s.pending.map((d) => d.type)).toEqual(['keepCard', 'keepCard', 'keepCard']);
    expect(s.era).toBe(1);
    const kept: Record<string, string> = {};
    while (s.pending[0]?.type === 'keepCard') {
      const clan = s.pending[0].clan;
      kept[clan] = s.clans[clan]!.hand[0]!;
      s = applyAction(s, { type: 'keepCard', clan, card: kept[clan]! });
    }
    expect(s).toMatchObject({ era: 2, turmoil: 0, step: 'draft' });
    expect(s.draft?.packets.oda).toHaveLength(8);
    s = settle(s, (x) => x.pending[0]?.type !== 'draftPick');
    expect(s.step).toBe('actions');
    for (const c of ['oda', 'tokugawa', 'takeda'] as const) {
      expect(s.clans[c]?.hand).toHaveLength(8); // 1 kept + 6 drafted + Era II clan card
      expect(s.clans[c]?.hand).toContain(kept[c]);
      expect(s.clans[c]?.hand).toContain(data.clans[c].clanCards[1]);
    }
    expect(s.market.every((m) => m.price === 3)).toBe(true);
  });

  it('upgrades stay in play across eras', () => {
    const s = settle(finishSeason(edit(ending, (x) => void (x.clans.oda!.upgrades = ['mint_1']))));
    expect(s.era).toBe(2);
    expect(s.clans.oda?.upgrades).toEqual(['mint_1']);
  });
});

describe('alliances', () => {
  it('Form Alliance asks the target; accepting allies both and ends the turn', () => {
    let t = applyAction(oda, { type: 'proposeAlliance', clan: 'oda', target: 'mori' });
    expect(t.pending[0]).toMatchObject({ type: 'allianceOffer', clan: 'mori', from: 'oda' });
    t = applyAction(t, { type: 'allianceOffer', clan: 'mori', accept: true });
    expect([t.clans.oda?.ally, t.clans.mori?.ally]).toEqual(['mori', 'oda']);
    expect(t.turnIndex).toBe(1);
    const refused = applyAction(applyAction(oda, { type: 'proposeAlliance', clan: 'oda', target: 'mori' }), { type: 'allianceOffer', clan: 'mori', accept: false });
    expect(refused.clans.oda?.ally).toBeNull();
  });

  it('refuses a second alliance or a barred proposer', () => {
    const allied = edit(oda, (x) => {
      x.clans.oda!.ally = 'mori';
      x.clans.mori!.ally = 'oda';
    });
    expect(() => applyAction(allied, { type: 'proposeAlliance', clan: 'oda', target: 'takeda' })).toThrow(/already allied/);
    const barred = edit(oda, (x) => void (x.clans.oda!.allianceBarredUntilEra = 2));
    expect(() => applyAction(barred, { type: 'proposeAlliance', clan: 'oda', target: 'takeda' })).toThrow(/until Era 2/);
  });

  it('either ally may leave peacefully in Winter; the other is not asked again', () => {
    const allied = edit(oda, (x) => {
      x.clans.oda!.ally = 'mori';
      x.clans.mori!.ally = 'oda';
    });
    let s = playUntil(allied, (x) => x.pending[0]?.type === 'allianceExit');
    expect(s.pending.filter((d) => d.type === 'allianceExit')).toHaveLength(2);
    expect(s.clans.oda?.allianceSeasons).toBe(3);
    s = applyAction(s, { type: 'allianceExit', clan: s.pending[0]!.clan, leave: true });
    expect(s.pending.some((d) => d.type === 'allianceExit')).toBe(false);
    expect([s.clans.oda?.ally, s.clans.mori?.ally, s.turmoil]).toEqual([null, null, allied.turmoil + 1]);
  });
});

describe('determinism with every system on', () => {
  it('replays the same game from the same seed and actions', () => {
    const run = () => {
      let s = fullGame(ALL_CLANS, 7);
      for (let i = 0; i < 200 && s.step !== 'gameOver'; i++) {
        s = applyAction(s, s.pending.length ? defaultResponse(s, data) : { type: 'rest', clan: s.order[s.turnIndex]! });
      }
      return s;
    };
    expect(run()).toEqual(run());
  });
});
