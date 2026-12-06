// March, Sea March and Naval Move (spec section 5). Each returns true if the
// move started a battle (the turn then ends when the battle does).

import { startBattle } from './battle';
import type { GameData } from './data';
import { addUnits, countOf, ownersAt, removeUnits, totalCount, unitsAt } from './forces';
import { areAllied, clanState } from './queries';
import { EngineError, NEUTRAL, UNIT_TYPES, type ClanId, type GameState, type MarchLeg, type Owner, type UnitCounts } from './types';
import { betray, log, setController } from './util';

function provinceName(data: GameData, id: string): string {
  const p = data.provinceById[id];
  if (!p) throw new EngineError(`Unknown province ${id}`);
  return p.name;
}

/** Checks the moving units exist (ready) at `from` and are land units; returns them cleaned. */
function landArmy(state: GameState, data: GameData, clan: ClanId, from: string, units: UnitCounts): UnitCounts {
  if (!state.provinces[from]) throw new EngineError(`Unknown province ${from}`);
  const ready = state.provinces[from]?.forces[clan]?.ready;
  const army: UnitCounts = {};
  for (const t of UNIT_TYPES) {
    const n = units[t] ?? 0;
    if (n === 0) continue;
    if (!Number.isInteger(n) || n < 0) throw new EngineError('Unit counts must be non-negative integers');
    if (data.units[t].domain !== 'land') throw new EngineError(`${data.units[t].name} can't march`);
    if (countOf(ready, t) < n) {
      throw new EngineError(`${data.clans[clan].name} has ${countOf(ready, t)} ready ${t} in ${provinceName(data, from)}`);
    }
    army[t] = n;
  }
  if (totalCount(army) === 0) throw new EngineError('Move at least one unit');
  return army;
}

/** Non-allied foreign owners at a location. */
function hostiles(state: GameState, clan: ClanId, location: string): Owner[] {
  return ownersAt(state, location).filter((o) => o !== clan && (o === NEUTRAL || !areAllied(state, clan, o)));
}

function allyOf(state: GameState, clan: ClanId): ClanId | null {
  return clanState(state, clan).ally;
}

/** Land units arrive in a province: battle if anyone else is there, otherwise take control. */
function arrive(
  state: GameState,
  data: GameData,
  clan: ClanId,
  to: string,
  army: UnitCounts,
  origin: string,
  bySea: boolean,
): boolean {
  const ally = allyOf(state, clan);
  const prov = state.provinces[to];
  if (!prov) throw new EngineError(`Unknown province ${to}`);
  // Allies may not end a March in each other's provinces: entering one is an attack.
  if (ally && (unitsAt(state, to, ally) > 0 || prov.controller === ally)) {
    betray(state, data, clan, `marched into ${provinceName(data, to)}`);
  }
  const defenders = ownersAt(state, to).filter((o) => o !== clan);
  if (defenders.length > 0) {
    // Only one other owner can hold a province; pick the largest to be safe.
    const defender = defenders.sort((a, b) => unitsAt(state, to, b) - unitsAt(state, to, a))[0] as Owner;
    startBattle(state, data, { kind: 'land', location: to, attacker: clan, defender, origin, bySea, army });
    return true;
  }
  addUnits(state, to, clan, army);
  log(state, data, `${data.clans[clan].name} moves ${describe(data, army)} to ${provinceName(data, to)}.`);
  setController(state, data, to, clan);
  return false;
}

/** Spring Floods and Heavy Snow close provinces to marching armies. */
function closedByEvent(state: GameState, data: GameData, to: string): void {
  if (state.mods.season.noMarchInto.includes(to)) throw new EngineError(`No March into ${provinceName(data, to)} this season`);
}

function describe(data: GameData, units: UnitCounts): string {
  return UNIT_TYPES.filter((t) => (units[t] ?? 0) > 0)
    .map((t) => `${units[t]} ${data.units[t].name.toLowerCase()}`)
    .join(', ');
}

/** Checks one group of a March (without moving it); returns its units. */
function checkLeg(state: GameState, data: GameData, clan: ClanId, from: string, leg: MarchLeg): UnitCounts {
  const { to, via } = leg;
  const army = landArmy(state, data, clan, from, leg.units);
  const fromDef = data.provinceById[from];
  if (!data.provinceById[to]) throw new EngineError(`Unknown province ${to}`);
  if (to === from) throw new EngineError('March to a different province');
  closedByEvent(state, data, to);

  if (via !== undefined) {
    if (data.clans[clan].passive !== 'cavalryDoubleMarch') throw new EngineError('Only Takeda cavalry may march 2 provinces');
    if (UNIT_TYPES.some((t) => t !== 'cavalry' && (army[t] ?? 0) > 0)) {
      throw new EngineError('Only cavalry may march 2 provinces');
    }
    const viaDef = data.provinceById[via];
    if (!viaDef || !fromDef?.neighbors.includes(via) || !viaDef.neighbors.includes(to) || via === to) {
      throw new EngineError(`${provinceName(data, to)} isn't 2 steps away through ${via}`);
    }
    if (hostiles(state, clan, via).length > 0) throw new EngineError(`Can't pass through ${viaDef.name}: it's occupied`);
  } else if (!fromDef?.neighbors.includes(to)) {
    throw new EngineError(`${provinceName(data, to)} isn't adjacent to ${provinceName(data, from)}`);
  }
  return army;
}

/** Would land units arriving here fight? (Anyone else's units are there.) */
export function marchFights(state: GameState, clan: ClanId, to: string): boolean {
  return ownersAt(state, to).some((o) => o !== clan);
}

/**
 * A March from one province. The army may split: `also` sends more groups to
 * other destinations. At most one group may start a battle; the peaceful
 * moves happen first, then the battle.
 */
export function march(
  state: GameState,
  data: GameData,
  a: { clan: ClanId; from: string; to: string; units: UnitCounts; via?: string; also?: MarchLeg[] },
): boolean {
  const { clan, from } = a;
  const legs: MarchLeg[] = [{ to: a.to, units: a.units, via: a.via }, ...(a.also ?? [])];
  const armies = legs.map((leg) => checkLeg(state, data, clan, from, leg));
  if (new Set(legs.map((l) => l.to)).size < legs.length) throw new EngineError('Each group must go to a different province');
  const ready = state.provinces[from]?.forces[clan]?.ready;
  for (const t of UNIT_TYPES) {
    const n = armies.reduce((k, army) => k + (army[t] ?? 0), 0);
    if (n > countOf(ready, t)) {
      throw new EngineError(`${data.clans[clan].name} has ${countOf(ready, t)} ready ${t} in ${provinceName(data, from)}`);
    }
  }
  const fights = legs.map((l) => marchFights(state, clan, l.to));
  if (fights.filter(Boolean).length > 1) throw new EngineError('Only one of the moves may start a battle');

  for (const army of armies) for (const t of UNIT_TYPES) if (army[t]) removeUnits(state, from, clan, t, army[t] as number);
  const order = legs.map((_, i) => i).sort((i, j) => Number(fights[i]) - Number(fights[j]));
  let battle = false;
  for (const i of order) battle = arrive(state, data, clan, (legs[i] as MarchLeg).to, armies[i] as UnitCounts, from, false) || battle;
  return battle;
}

export function seaMarch(
  state: GameState,
  data: GameData,
  a: { clan: ClanId; from: string; path: string[]; to: string; units: UnitCounts },
): boolean {
  const { clan, from, path, to } = a;
  const army = landArmy(state, data, clan, from, a.units);
  const fromDef = data.provinceById[from];
  const toDef = data.provinceById[to];
  if (!toDef) throw new EngineError(`Unknown province ${to}`);
  if (to === from) throw new EngineError('Land in a different province');
  if (path.length === 0) throw new EngineError('A Sea March needs at least one sea zone');
  if (state.mods.season.noSea) throw new EngineError('No Sea March this season (Typhoon)');
  closedByEvent(state, data, to);

  const first = path[0] as string;
  if (!fromDef?.seaZones.includes(first)) throw new EngineError(`${fromDef?.name ?? from} doesn't touch ${first}`);
  path.forEach((z, i) => {
    const zone = data.seaZoneById[z];
    if (!zone) throw new EngineError(`Unknown sea zone ${z}`);
    if (i > 0 && !zone.neighbors.includes(path[i - 1] as string)) throw new EngineError(`${path[i - 1]} and ${z} aren't adjacent`);
    if (countOf(state.seaZones[z]?.forces[clan]?.ready, 'ship') === 0) {
      throw new EngineError(`Every sea zone on the route needs one of your ready ships (${z} has none)`);
    }
  });
  const last = path[path.length - 1] as string;
  if (!toDef.seaZones.includes(last)) throw new EngineError(`${toDef.name} isn't on ${last}`);

  const ships = countOf(state.seaZones[first]?.forces[clan]?.ready, 'ship');
  const capacity = ships * (data.units.ship.capacity ?? 3);
  if (totalCount(army) > capacity) {
    throw new EngineError(`${ships} ship(s) in ${first} carry up to ${capacity} units`);
  }

  for (const t of UNIT_TYPES) if (army[t]) removeUnits(state, from, clan, t, army[t] as number);
  log(state, data, `${data.clans[clan].name} sails from ${fromDef.name} via ${path.join(', ')}.`);
  return arrive(state, data, clan, to, army, from, true);
}

export function navalMove(
  state: GameState,
  data: GameData,
  a: { clan: ClanId; from: string; to: string; ships: number },
): boolean {
  const { clan, from, to, ships } = a;
  const fromZone = data.seaZoneById[from];
  if (!fromZone) throw new EngineError(`Unknown sea zone ${from}`);
  if (!data.seaZoneById[to]) throw new EngineError(`Unknown sea zone ${to}`);
  if (!fromZone.neighbors.includes(to)) throw new EngineError(`${from} and ${to} aren't adjacent`);
  if (!Number.isInteger(ships) || ships <= 0) throw new EngineError('Move at least one ship');
  const have = countOf(state.seaZones[from]?.forces[clan]?.ready, 'ship');
  if (have < ships) throw new EngineError(`${data.clans[clan].name} has ${have} ready ships in ${from}`);
  if (state.mods.season.noSea) throw new EngineError('No Naval Move this season (Typhoon)');

  removeUnits(state, from, clan, 'ship', ships);
  const army: UnitCounts = { ship: ships };
  const ally = allyOf(state, clan);
  if (ally && unitsAt(state, to, ally) > 0 && hostiles(state, clan, to).length === 0) {
    // Allied ships may share a zone.
    addUnits(state, to, clan, army);
    log(state, data, `${data.clans[clan].name} moves ${ships} ship(s) from ${from} to ${to}.`);
    return false;
  }
  const enemies = hostiles(state, clan, to);
  if (enemies.length > 0) {
    const defender = enemies.sort((x, y) => unitsAt(state, to, y) - unitsAt(state, to, x))[0] as Owner;
    startBattle(state, data, { kind: 'naval', location: to, attacker: clan, defender, origin: from, bySea: true, army });
    return true;
  }
  addUnits(state, to, clan, army);
  log(state, data, `${data.clans[clan].name} moves ${ships} ship(s) from ${from} to ${to}.`);
  return false;
}
