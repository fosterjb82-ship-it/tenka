// Read-only questions about a game state. Shared by rules code, AI and UI
// (e.g. the clan panel's income and upkeep previews).

import type { GameData } from './data';
import { clanUnitTotals, unitsAt } from './forces';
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

// ---- Upkeep ----------------------------------------------------------------

export interface UpkeepBill {
  landUnits: number;
  ships: number;
  rice: number;
  money: number;
}

/** Winter upkeep: 1 rice per 2 land units (daimyo free), 1 money per 2 ships, rounded up. */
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
  return {
    landUnits,
    ships,
    rice: Math.ceil(landUnits / landUnitsPerRice),
    money: Math.ceil(ships / shipsPerMoney),
  };
}

/** How many land units and ships a clan must remove before it can pay upkeep. */
export function upkeepShortfall(state: GameState, clan: ClanId, data: GameData): { landUnits: number; ships: number } {
  const c = clanState(state, clan);
  const bill = upkeepBill(state, clan, data);
  const { landUnitsPerRice, shipsPerMoney } = data.rules.upkeep;
  return {
    landUnits: Math.max(0, bill.landUnits - c.rice * landUnitsPerRice),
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
    else trade.push({ zone, money: data.rules.harvest.tradeIncome });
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

  const rawRice = provinceRice + allianceRice;
  const rawMoney = provinceMoney + allianceMoney + trade.reduce((s, t) => s + t.money, 0);
  const round = Math[data.rules.harvest.difficultyRounding];
  return {
    provinceRice,
    provinceMoney,
    trade,
    blockaded,
    allianceRice,
    allianceMoney,
    multiplier: c.incomeMultiplier,
    rice: round(rawRice * c.incomeMultiplier),
    money: round(rawMoney * c.incomeMultiplier),
  };
}
