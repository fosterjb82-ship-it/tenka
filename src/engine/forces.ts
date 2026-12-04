// Helpers for reading and changing unit stacks in provinces and sea zones.

import type { GameData } from './data';
import {
  EngineError,
  UNIT_TYPES,
  type ClanId,
  type Force,
  type Forces,
  type GameState,
  type Owner,
  type UnitCounts,
  type UnitType,
} from './types';

export function countOf(counts: UnitCounts | undefined, type: UnitType): number {
  return counts?.[type] ?? 0;
}

export function totalCount(counts: UnitCounts | undefined): number {
  if (!counts) return 0;
  let n = 0;
  for (const t of UNIT_TYPES) n += counts[t] ?? 0;
  return n;
}

/** Forces object of a province or sea zone. */
export function forcesAt(state: GameState, location: string): Forces {
  const p = state.provinces[location];
  if (p) return p.forces;
  const z = state.seaZones[location];
  if (z) return z.forces;
  throw new EngineError(`Unknown location: ${location}`);
}

export function forceOf(state: GameState, location: string, owner: Owner): Force | undefined {
  return forcesAt(state, location)[owner];
}

/** Units of one owner at a location (ready + routed). */
export function unitsAt(state: GameState, location: string, owner: Owner, type?: UnitType): number {
  const f = forceOf(state, location, owner);
  if (!f) return 0;
  if (type) return countOf(f.ready, type) + countOf(f.routed, type);
  return totalCount(f.ready) + totalCount(f.routed);
}

/** Owners with at least one unit at a location. */
export function ownersAt(state: GameState, location: string): Owner[] {
  const forces = forcesAt(state, location);
  return (Object.keys(forces) as Owner[]).filter((o) => unitsAt(state, location, o) > 0);
}

export function addUnits(state: GameState, location: string, owner: Owner, units: UnitCounts, routed = false): void {
  const forces = forcesAt(state, location);
  const force = (forces[owner] ??= { ready: {}, routed: {} });
  const bucket = routed ? force.routed : force.ready;
  for (const t of UNIT_TYPES) {
    const n = units[t] ?? 0;
    if (n > 0) bucket[t] = (bucket[t] ?? 0) + n;
  }
}

export function removeUnits(
  state: GameState,
  location: string,
  owner: Owner,
  type: UnitType,
  count: number,
  routed = false,
): void {
  const forces = forcesAt(state, location);
  const force = forces[owner];
  const bucket = force ? (routed ? force.routed : force.ready) : undefined;
  const have = countOf(bucket, type);
  if (!force || !bucket || have < count) {
    throw new EngineError(`${owner} has ${have} ${routed ? 'routed ' : ''}${type} at ${location}, can't remove ${count}`);
  }
  if (have === count) delete bucket[type];
  else bucket[type] = have - count;
  if (totalCount(force.ready) === 0 && totalCount(force.routed) === 0) delete forces[owner];
}

/** Stand every routed unit up (start of each season). */
export function standUpAll(state: GameState): void {
  for (const loc of [...Object.values(state.provinces), ...Object.values(state.seaZones)]) {
    for (const force of Object.values(loc.forces)) {
      if (!force) continue;
      for (const t of UNIT_TYPES) {
        const n = force.routed[t] ?? 0;
        if (n > 0) force.ready[t] = (force.ready[t] ?? 0) + n;
      }
      force.routed = {};
    }
  }
}

/** All of a clan's units on the board, by type (ready + routed, land and sea). */
export function clanUnitTotals(state: GameState, clan: ClanId): Record<UnitType, number> {
  const totals = Object.fromEntries(UNIT_TYPES.map((t) => [t, 0])) as Record<UnitType, number>;
  for (const loc of [...Object.values(state.provinces), ...Object.values(state.seaZones)]) {
    const f = loc.forces[clan];
    if (!f) continue;
    for (const t of UNIT_TYPES) totals[t] += countOf(f.ready, t) + countOf(f.routed, t);
  }
  return totals;
}

/** Pieces left in a clan's pool (limit minus pieces on the board and on the Fallen pile). */
export function poolRemaining(state: GameState, clan: ClanId, data: GameData): Record<UnitType, number> {
  const onBoard = clanUnitTotals(state, clan);
  const fallen = state.fallen[clan];
  const pool = {} as Record<UnitType, number>;
  for (const t of UNIT_TYPES) pool[t] = Math.max(0, data.pieceLimits[t] - onBoard[t] - countOf(fallen, t));
  return pool;
}
