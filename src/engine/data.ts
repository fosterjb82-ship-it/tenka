// Loads and indexes the static game data (map, units, clans, rules).
// Imported as JSON modules so the same code works in Vite, Vitest and Node (tsx).

import mapJson from '../../data/map.json';
import unitsJson from '../../data/units.json';
import clansJson from '../../data/clans.json';
import rulesJson from '../../data/rules.json';
import era1Json from '../../data/cards.era1.json';
import era2Json from '../../data/cards.era2.json';
import era3Json from '../../data/cards.era3.json';
import clanCardsJson from '../../data/cards.clan.json';
import eventsJson from '../../data/events.json';
import type { ClanId, Season, UnitCounts, UnitType } from './types';

// ---- Cards and events ------------------------------------------------------

/**
 * One typed effect. Cards and events are data: a small set of handlers in the
 * engine reads these (spec section 14), so there is no code per card.
 */
export interface Effect {
  type: string;
  amount?: number;
  faces?: number[];
  unit?: UnitType;
  rice?: number;
  money?: number;
  count?: number;
  min?: number;
  card?: string;
  where?: 'oneCastle' | 'everyCastle';
  province?: string;
  provinces?: string[];
  zones?: string[];
  units?: UnitCounts;
  max?: number;
  when?: 'thisSeason' | 'nextSpring';
}

export interface AgendaCondition {
  type: string;
  count?: number;
  amount?: number;
  provinces?: string[];
  extra?: number;
}

export interface CardDef {
  id: string;
  name: string;
  type: 'tactic' | 'agenda' | 'upgrade';
  /** 1–3; clan cards carry their era too. */
  era: number;
  copies: number;
  /** Clan cards only. */
  clan?: ClanId;
  /** Tactics: who may play it. */
  side?: 'attacker' | 'defender' | 'either';
  /** Tactics: 'castle' (defending a castle) or 'seaMarch' (attacking from the sea). */
  requires?: 'castle' | 'seaMarch';
  effects?: Effect[];
  condition?: AgendaCondition;
  reward?: Effect[];
  cost?: { money: number };
  text: string;
  /** Rough worth, used by the AI to draft, keep and buy. */
  value: number;
}

export interface EventDef {
  id: string;
  name: string;
  copies: number;
  effects: Effect[];
  text: string;
  nanban?: boolean;
}

export interface ProvinceDef {
  id: string;
  name: string;
  region: string;
  type: 'rice' | 'money' | 'both';
  rice: number;
  money: number;
  castle: boolean;
  coast: boolean;
  port: string | null;
  home: ClanId | null;
  neighbors: string[];
  seaZones: string[];
  anchor: [number, number];
  maskColor: [number, number, number];
}

export interface SeaZoneDef {
  id: string;
  name: string;
  openOcean: boolean;
  trade: string | null;
  coastalProvinces: string[];
  neighbors: string[];
  anchor: [number, number];
  maskColor: [number, number, number];
}

export interface BoardDef {
  width: number;
  height: number;
  image: string;
  regionMask: string;
  maskEncoding: string;
  /** The legend printed on the map art: its box and the centre of each symbol (board pixels). */
  legend: { box: [number, number, number, number]; iconSize: number; icons: Record<'castle' | 'port' | 'rice' | 'money' | 'kyoto', [number, number]> };
  /** The art this board was built from (scripts/build-map-v03.py). */
  source?: unknown;
}

export interface MapDef {
  board: BoardDef;
  provinces: ProvinceDef[];
  seaZones: SeaZoneDef[];
}

export interface UnitDef {
  name: string;
  domain: 'land' | 'sea';
  cost: { rice: number; money: number };
  hitsOn: number[];
  casualtyOn: number[];
  dice: number;
  attackDice: number;
  musterable: boolean;
  locked: boolean;
  upkeepClass: 'land' | 'ship' | 'free';
  capacity?: number;
  bonusDice?: number;
  rerolls?: number;
  /** Daimyo bonus dice roll as this unit. */
  bonusDiceAs?: UnitType;
}

export interface ClanDef {
  name: string;
  home: string;
  color: [number, number, number];
  passive: string;
  passiveText: string;
  clanCards: string[];
}

export interface Rules {
  actionsPerSeason: number;
  seasons: Season[];
  actionSeasons: Season[];
  start: {
    rice: number;
    money: number;
    homeFortify: number;
    homeUnits: UnitCounts;
    portBonus: UnitCounts;
    noPortBonus: UnitCounts;
  };
  neutral: {
    castleGarrison: UnitCounts;
    kyotoGarrison: UnitCounts;
    unusedHomeGarrison: UnitCounts;
    castleFortify: number;
  };
  economy: {
    sellRice: { rice: number; money: number; perSeason: number };
    restRice: number;
    fortifyCost: number;
    fortifyMax: number;
    musterBase: number;
  };
  harvest: {
    tradeZones: string[];
    tradeIncome: number;
    allianceIncome: { rice: number; money: number };
    tokugawaAllianceIncome: { rice: number; money: number };
    difficultyRounding: 'floor' | 'round' | 'ceil';
  };
  upkeep: { landUnitsPerRice: number; shipsPerMoney: number };
  turmoil: {
    max: number;
    winter: number;
    castleChange: number;
    kyotoChange: number;
    /** Taking a castle from a neutral garrison counts as it changing hands. */
    neutralCastleCounts: boolean;
    fallenPileSize: number;
    fallenPile: number;
    daimyoKilled: number;
    betrayal: number;
  };
  battle: {
    /** A guard-cancelled casualty also stops counting toward the score (false: it still scores as a hit). */
    guardCancelsScore: boolean;
    /** Castle cancels plain hits first, then casualties (false: hits only). */
    castleCancelsCasualties: boolean;
    oddsSamples: number;
    /** Ships in adjacent sea zones may support naval battles. */
    navalSupport: boolean;
    /** A defeated neutral garrison is destroyed instead of retreating. */
    neutralLosersDestroyed: boolean;
    /** Routed units retreating into an empty province take control of it. */
    retreatTakesControl: boolean;
  };
  game: { eras: number; yearCap: number; kyoto: string; dominationProvinces: number };
  draft: { dealt: number; kept: number; passDirection: Record<string, 'left' | 'right'>; carryOver: number };
  market: {
    slots: number;
    entryPrice: number;
    dropPerSeason: number;
    minPrice: number;
    sakaiProvince: string;
    sakaiDiscount: number;
  };
  difficulty: Record<'easy' | 'normal' | 'hard', { income: number; noise: string }>;
}

export interface GameData {
  map: MapDef;
  provinceById: Record<string, ProvinceDef>;
  seaZoneById: Record<string, SeaZoneDef>;
  /** Province index in map.provinces (mask R channel = index + 1). */
  provinceIndex: Record<string, number>;
  seaZoneIndex: Record<string, number>;
  units: Record<UnitType, UnitDef>;
  pieceLimits: Record<UnitType, number>;
  /** Order in which units are removed when a clan can't pay upkeep and takes the default. */
  disbandOrder: UnitType[];
  clans: Record<ClanId, ClanDef>;
  seatOrder: ClanId[];
  rules: Rules;
  cards: Record<string, CardDef>;
  /** Each era's deck, one id per copy, in data order (shuffled when dealt). */
  eraDecks: Record<number, string[]>;
  events: Record<string, EventDef>;
  /** Each season's event deck, one id per copy. */
  eventDecks: Record<Season, string[]>;
}

export function buildGameData(input: {
  map: MapDef;
  units: { units: Record<UnitType, UnitDef>; pieceLimits: Record<UnitType, number>; disbandOrder: UnitType[] };
  clans: { seatOrder: ClanId[]; clans: Record<ClanId, ClanDef> };
  rules: Rules;
  eraCards: { era: number; cards: CardDef[] }[];
  clanCards: { cards: CardDef[] };
  events: Record<Season, EventDef[]>;
}): GameData {
  const provinceById: Record<string, ProvinceDef> = {};
  const provinceIndex: Record<string, number> = {};
  input.map.provinces.forEach((p, i) => {
    provinceById[p.id] = p;
    provinceIndex[p.id] = i;
  });
  const seaZoneById: Record<string, SeaZoneDef> = {};
  const seaZoneIndex: Record<string, number> = {};
  input.map.seaZones.forEach((z, i) => {
    seaZoneById[z.id] = z;
    seaZoneIndex[z.id] = i;
  });
  const cards: Record<string, CardDef> = {};
  const eraDecks: Record<number, string[]> = {};
  for (const deck of input.eraCards) {
    const ids: string[] = [];
    for (const c of deck.cards) {
      cards[c.id] = c;
      for (let i = 0; i < c.copies; i++) ids.push(c.id);
    }
    eraDecks[deck.era] = ids;
  }
  for (const c of input.clanCards.cards) cards[c.id] = c;
  const events: Record<string, EventDef> = {};
  const eventDecks = {} as Record<Season, string[]>;
  for (const [season, list] of Object.entries(input.events) as [Season, EventDef[]][]) {
    eventDecks[season] = [];
    for (const e of list) {
      events[e.id] = e;
      for (let i = 0; i < e.copies; i++) eventDecks[season].push(e.id);
    }
  }
  return {
    cards,
    eraDecks,
    events,
    eventDecks,
    map: input.map,
    provinceById,
    seaZoneById,
    provinceIndex,
    seaZoneIndex,
    units: input.units.units,
    pieceLimits: input.units.pieceLimits,
    disbandOrder: input.units.disbandOrder,
    clans: input.clans.clans,
    seatOrder: input.clans.seatOrder,
    rules: input.rules,
  };
}

/** The shipped game data. */
export const defaultData: GameData = buildGameData({
  map: mapJson as MapDef,
  units: unitsJson as Parameters<typeof buildGameData>[0]['units'],
  clans: clansJson as Parameters<typeof buildGameData>[0]['clans'],
  rules: rulesJson as Rules,
  eraCards: [era1Json, era2Json, era3Json] as { era: number; cards: CardDef[] }[],
  clanCards: clanCardsJson as { cards: CardDef[] },
  events: eventsJson as Record<Season, EventDef[]>,
});

/** Copy of the data with some rules replaced (for tests, sandbox and tuning). */
export function withRules(data: GameData, patch: (rules: Rules) => void): GameData {
  const rules = structuredClone(data.rules);
  patch(rules);
  return { ...data, rules };
}

/** Lists inconsistencies in the map's links (empty when the map is sound). */
export function validateMap(data: GameData): string[] {
  const errors: string[] = [];
  for (const p of data.map.provinces) {
    for (const n of p.neighbors) {
      const other = data.provinceById[n];
      if (!other) errors.push(`${p.id}: unknown neighbor ${n}`);
      else if (!other.neighbors.includes(p.id)) errors.push(`${p.id} -> ${n} is one-way`);
    }
    for (const z of p.seaZones) {
      const zone = data.seaZoneById[z];
      if (!zone) errors.push(`${p.id}: unknown sea zone ${z}`);
      else if (!zone.coastalProvinces.includes(p.id)) errors.push(`${p.id} touches ${z} but ${z} doesn't list it`);
    }
    if (p.port && !p.seaZones.includes(p.port)) errors.push(`${p.id}: port ${p.port} isn't adjacent`);
  }
  for (const z of data.map.seaZones) {
    for (const n of z.neighbors) {
      const other = data.seaZoneById[n];
      if (!other) errors.push(`${z.id}: unknown neighbor ${n}`);
      else if (!other.neighbors.includes(z.id)) errors.push(`${z.id} -> ${n} is one-way`);
    }
    if (z.openOcean && (z.coastalProvinces.length > 0 || z.trade)) errors.push(`${z.id}: open ocean with coast or trade`);
  }
  for (const id of data.seatOrder) {
    for (const card of data.clans[id].clanCards) {
      if (data.cards[card]?.clan !== id) errors.push(`clan ${id}: clan card ${card} missing or not theirs`);
    }
    const home = data.clans[id]?.home;
    if (!home || data.provinceById[home]?.home !== id) errors.push(`clan ${id}: home ${home} doesn't match map`);
  }
  return errors;
}
