// Game setup (spec section 3).

import { defaultData, type GameData } from './data';
import { addUnits } from './forces';
import { freshEventDecks, freshMods } from './events';
import { advance } from './flow';
import { nextInt, seedToState } from './rng';
import {
  EngineError,
  NEUTRAL,
  type ClanId,
  type ClanState,
  type GameConfig,
  type GameState,
  type ProvinceState,
  type SeaZoneState,
} from './types';
import { log } from './util';

export function createGame(config: GameConfig, data: GameData = defaultData): GameState {
  const { players } = config;
  if (players.length < 2 || players.length > data.seatOrder.length) {
    throw new EngineError(`A game needs 2–${data.seatOrder.length} clans (got ${players.length})`);
  }
  const ids = players.map((p) => p.clan);
  if (new Set(ids).size !== ids.length) throw new EngineError('Each clan can only be played once');
  for (const id of ids) if (!data.clans[id]) throw new EngineError(`Unknown clan ${id}`);
  if (!Number.isInteger(config.seed)) throw new EngineError('Seed must be an integer');

  const rules = data.rules;
  const seats = data.seatOrder.filter((id) => ids.includes(id));

  const clans: Partial<Record<ClanId, ClanState>> = {};
  for (const p of players) {
    const difficulty = p.controller === 'ai' ? (p.difficulty ?? 'normal') : null;
    clans[p.clan] = {
      id: p.clan,
      controller: p.controller,
      difficulty,
      incomeMultiplier: difficulty ? rules.difficulty[difficulty].income : 1,
      rice: rules.start.rice,
      money: rules.start.money,
      soldRiceThisSeason: false,
      unlocked: [],
      ally: null,
      allianceBarredUntilEra: 0,
      daimyoAwaitingReturn: false,
      outOfKyotoRace: false,
      hand: [],
      upgrades: [],
      battlesWon: 0,
      beatLeader: false,
      envoyReady: false,
      allianceSeasons: 0,
      kyotoDice: 0,
    };
  }

  const provinces: Record<string, ProvinceState> = {};
  for (const p of data.map.provinces) {
    provinces[p.id] = { controller: null, fortify: 0, forces: {} };
  }
  const seaZones: Record<string, SeaZoneState> = {};
  for (const z of data.map.seaZones) seaZones[z.id] = { forces: {} };

  const state: GameState = {
    version: 2,
    options: { cards: true, events: true, ...config.options },
    seed: config.seed,
    rng: seedToState(config.seed),
    seats,
    clans,
    provinces,
    seaZones,
    era: 1,
    year: 1,
    seasonIndex: 0,
    firstSeat: 0,
    order: [],
    round: 0,
    turnIndex: 0,
    step: 'seasonStart',
    turmoil: 0,
    eraEnding: false,
    fallen: {},
    battle: null,
    lastBattle: null,
    nextBattleId: 1,
    pending: [],
    market: [],
    draft: null,
    events: { decks: { spring: [], summer: [], autumn: [], winter: [] }, discards: { spring: [], summer: [], autumn: [], winter: [] }, current: null },
    mods: freshMods(),
    winner: null,
    log: [],
  };

  // Clan homes: castle at fortify level 1, starting army, and a ship (or cavalry without a port).
  for (const id of seats) {
    const home = data.clans[id].home;
    const def = data.provinceById[home];
    if (!def) throw new EngineError(`Clan ${id} home ${home} is not on the map`);
    const prov = provinces[home] as ProvinceState;
    prov.controller = id;
    prov.fortify = rules.start.homeFortify;
    addUnits(state, home, id, rules.start.homeUnits);
    if (def.port) addUnits(state, def.port, id, rules.start.portBonus);
    else addUnits(state, home, id, rules.start.noPortBonus);
  }

  // Everything else is neutral. Castles get a garrison; unused clan homes get a bigger one.
  for (const def of data.map.provinces) {
    if (def.home && seats.includes(def.home)) continue;
    const prov = provinces[def.id] as ProvinceState;
    if (!def.castle) continue;
    const garrison =
      def.id === rules.game.kyoto
        ? rules.neutral.kyotoGarrison
        : def.home
          ? rules.neutral.unusedHomeGarrison
          : rules.neutral.castleGarrison;
    prov.controller = NEUTRAL;
    prov.fortify = rules.neutral.castleFortify;
    addUnits(state, def.id, NEUTRAL, garrison);
  }

  state.firstSeat = nextInt(state, seats.length);
  log(
    state,
    data,
    `New game (seed ${config.seed}): ${seats.map((c) => data.clans[c].name).join(', ')}. ` +
      `${data.clans[seats[state.firstSeat] as ClanId].name} goes first.`,
  );
  if (state.options.events) state.events = freshEventDecks(state, data);
  // Era I opens with the draft, which deals the clan cards too.
  state.step = state.options.cards ? 'draft' : 'seasonStart';

  advance(state, data);
  return state;
}
