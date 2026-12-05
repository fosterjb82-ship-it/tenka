// Read-only questions about a game state. Shared by rules code, AI and UI
// (e.g. the clan panel's income and upkeep previews).

import type { Effect, GameData } from './data';
import { clanUnitTotals, countOf, totalCount, unitsAt } from './forces';
import { EngineError, NEUTRAL, type ClanId, type ClanState, type GameState, type Season, type UnitType } from './types';

export function currentSeason(state: GameState, data: GameData): Season {
  const s = data.rules.seasons[state.seasonIndex];
  if (!s) throw new EngineError(`Bad season index ${state.seasonIndex}`);
  return s;
}

export function clanState(state: GameState, clan: ClanId): ClanState {
  const c = state.clans[clan];
  if (!c) throw new EngineError(`Clan ${clan} is not in this game`);
  return c;
}

export function clansInGame(state: GameState): ClanId[] {
  return state.seats;
}

/** Who the engine is waiting on: the clan owing a decision, or the clan whose action it is. */
export function activeClan(state: GameState): ClanId | null {
  const d = state.pending[0];
  if (d) return d.clan;
  if (state.step === 'actions') return state.order[state.turnIndex] ?? null;
  return null;
}

export function controlledProvinces(state: GameState, clan: ClanId): string[] {
  return Object.entries(state.provinces)
    .filter(([, p]) => p.controller === clan)
    .map(([id]) => id);
}

export function controlledCastles(state: GameState, clan: ClanId, data: GameData): string[] {
  return controlledProvinces(state, clan).filter((id) => data.provinceById[id]?.castle);
}

export function kyotoHolder(state: GameState, data: GameData): ClanId | null {
  const c = state.provinces[data.rules.game.kyoto]?.controller;
  return c && c !== NEUTRAL ? c : null;
}

export function areAllied(state: GameState, a: ClanId, b: ClanId): boolean {
  return a !== b && state.clans[a]?.ally === b;
}

/** Another clan (not allied) — neutrals don't have ships, so they never blockade. */
export function isEnemy(state: GameState, clan: ClanId, other: string): other is ClanId {
  return other !== clan && other !== NEUTRAL && !areAllied(state, clan, other as ClanId);
}

/** Clans with the most provinces (all of them, if tied). */
export function provinceLeaders(state: GameState): ClanId[] {
  const counts = state.seats.map((c) => [c, controlledProvinces(state, c).length] as const);
  const best = Math.max(0, ...counts.map(([, n]) => n));
  return best === 0 ? [] : counts.filter(([, n]) => n === best).map(([c]) => c);
}

// ---- Cards in play ---------------------------------------------------------

/** Effects of every upgrade a clan has in play. */
export function upgradeEffects(state: GameState, clan: ClanId, data: GameData, type?: string): Effect[] {
  const out: Effect[] = [];
  for (const id of state.clans[clan]?.upgrades ?? []) {
    for (const e of data.cards[id]?.effects ?? []) if (!type || e.type === type) out.push(e);
  }
  return out;
}

/** What one unit costs this clan to muster, after its passive and upgrades (events are per Muster). */
export function unitCost(state: GameState, clan: ClanId, unit: UnitType, data: GameData): { rice: number; money: number } {
  let { rice, money } = data.units[unit].cost;
  if (unit === 'ship' && data.clans[clan].passive === 'navalPower') money -= 1;
  for (const e of upgradeEffects(state, clan, data, 'costModifier')) {
    if (e.unit !== unit) continue;
    rice += e.rice ?? 0;
    money += e.money ?? 0;
  }
  return { rice: Math.max(0, rice), money: Math.max(0, money) };
}

/** A market card's price for this clan: Sakai (Settsu), Oda and Merchant Guilds discounts, never below the minimum. */
export function marketPrice(state: GameState, clan: ClanId, index: number, data: GameData): number {
  const slot = state.market[index];
  if (!slot) throw new EngineError(`No market card ${index}`);
  const m = data.rules.market;
  let price = slot.price;
  if (state.provinces[m.sakaiProvince]?.controller === clan) price -= m.sakaiDiscount;
  if (data.clans[clan].passive === 'marketDiscount') price -= 1;
  price -= state.mods.season.marketDiscount;
  return Math.max(m.minPrice, price);
}

// ---- Upkeep ----------------------------------------------------------------

export interface UpkeepBill {
  landUnits: number;
  ships: number;
  rice: number;
  money: number;
  /** Rice taken off by Granary and Mild Winter. */
  riceDiscount: number;
  /** Rice added by Harsh Winter. */
  riceSurcharge: number;
}

/**
 * Armies in the field: provinces holding this clan's land units that aren't one
 * of its own castles (Harsh Winter). Garrisons in your castles are sheltered.
 */
export function fieldArmies(state: GameState, clan: ClanId, data: GameData): number {
  return Object.entries(state.provinces).filter(([id, p]) => {
    const f = p.forces[clan];
    const land = totalCount(f?.ready) + totalCount(f?.routed) - countOf(f?.ready, 'daimyo') - countOf(f?.routed, 'daimyo');
    return land > 0 && !(data.provinceById[id]?.castle && p.controller === clan);
  }).length;
}

function riceAdjustments(state: GameState, clan: ClanId, data: GameData): { discount: number; surcharge: number } {
  const granary = upgradeEffects(state, clan, data, 'upkeepModifier').reduce((n, e) => n - (e.rice ?? 0), 0);
  const m = state.mods.season;
  return { discount: granary + m.upkeepDiscount, surcharge: m.harshWinter * fieldArmies(state, clan, data) };
}

/** Winter upkeep: 1 rice per 2 land units (daimyo free), 1 money per 2 ships, rounded up; then cards and events. */
export function upkeepBill(state: GameState, clan: ClanId, data: GameData): UpkeepBill {
  const totals = clanUnitTotals(state, clan);
  let landUnits = 0;
  let ships = 0;
  for (const [t, n] of Object.entries(totals) as [UnitType, number][]) {
    const cls = data.units[t].upkeepClass;
    if (cls === 'land') landUnits += n;
    else if (cls === 'ship') ships += n;
  }
  const { landUnitsPerRice, shipsPerMoney } = data.rules.upkeep;
  const adj = riceAdjustments(state, clan, data);
  return {
    landUnits,
    ships,
    rice: Math.max(0, Math.ceil(landUnits / landUnitsPerRice) - adj.discount + adj.surcharge),
    money: Math.ceil(ships / shipsPerMoney),
    riceDiscount: adj.discount,
    riceSurcharge: adj.surcharge,
  };
}

/** How many land units and ships a clan must remove before it can pay upkeep. */
export function upkeepShortfall(state: GameState, clan: ClanId, data: GameData): { landUnits: number; ships: number } {
  const c = clanState(state, clan);
  const bill = upkeepBill(state, clan, data);
  const { landUnitsPerRice, shipsPerMoney } = data.rules.upkeep;
  const adj = riceAdjustments(state, clan, data);
  const affordable = Math.max(0, c.rice + adj.discount - adj.surcharge) * landUnitsPerRice;
  let landUnits = Math.max(0, bill.landUnits - affordable);
  // Famine: a clan that comes up short loses one unit more (if it has one).
  if (landUnits > 0 && state.mods.season.famine) landUnits = Math.min(bill.landUnits, landUnits + 1);
  return {
    landUnits,
    ships: Math.max(0, bill.ships - c.money * shipsPerMoney),
  };
}

// ---- Harvest ---------------------------------------------------------------

export interface HarvestBreakdown {
  provinceRice: number;
  provinceMoney: number;
  trade: { zone: string; money: number }[];
  blockaded: string[];
  allianceRice: number;
  allianceMoney: number;
  /** Money from upgrades (Mint, Kai Gold Mines). */
  upgradeMoney: number;
  /** Rice from events (+ bonus per rice province, − penalty). */
  eventRice: number;
  multiplier: number;
  /** Totals after the difficulty multiplier. */
  rice: number;
  money: number;
}

export function harvestIncome(state: GameState, clan: ClanId, data: GameData): HarvestBreakdown {
  const c = clanState(state, clan);
  const owned = controlledProvinces(state, clan);
  let provinceRice = 0;
  let provinceMoney = 0;
  for (const id of owned) {
    const def = data.provinceById[id];
    if (!def) continue;
    provinceRice += def.rice;
    provinceMoney += def.money;
  }

  const trade: { zone: string; money: number }[] = [];
  const blockaded: string[] = [];
  for (const zone of data.rules.harvest.tradeZones) {
    if (unitsAt(state, zone, clan, 'ship') === 0) continue;
    const hasPort = owned.some((id) => data.provinceById[id]?.port === zone);
    if (!hasPort) continue;
    const enemyShip = Object.keys(state.seaZones[zone]?.forces ?? {}).some(
      (owner) => isEnemy(state, clan, owner) && unitsAt(state, zone, owner as ClanId, 'ship') > 0,
    );
    if (enemyShip) blockaded.push(zone);
    else trade.push({ zone, money: data.rules.harvest.tradeIncome + state.mods.year.tradeBonus });
  }

  let allianceRice = 0;
  let allianceMoney = 0;
  if (c.ally) {
    const pay =
      data.clans[clan].passive === 'allianceIncome'
        ? data.rules.harvest.tokugawaAllianceIncome
        : data.rules.harvest.allianceIncome;
    allianceRice = pay.rice;
    allianceMoney = pay.money;
  }

  const upgradeMoney = upgradeEffects(state, clan, data, 'harvestMoney').reduce((n, e) => n + (e.amount ?? 0), 0);
  const h = state.mods.harvest;
  const riceProvinces = owned.filter((id) => (data.provinceById[id]?.rice ?? 0) > 0).length;
  const beforeEvents = provinceRice + allianceRice;
  const eventRice = Math.max(-beforeEvents, h.riceProvinceBonus * riceProvinces - h.ricePenalty);

  const rawRice = beforeEvents + eventRice;
  const rawMoney = provinceMoney + allianceMoney + upgradeMoney + trade.reduce((s, t) => s + t.money, 0);
  const round = Math[data.rules.harvest.difficultyRounding];
  return {
    provinceRice,
    provinceMoney,
    trade,
    blockaded,
    allianceRice,
    allianceMoney,
    upgradeMoney,
    eventRice,
    multiplier: c.incomeMultiplier,
    rice: round(rawRice * c.incomeMultiplier),
    money: round(rawMoney * c.incomeMultiplier),
  };
}
