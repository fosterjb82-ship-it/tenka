import type { GameData } from './data';
import { addUnits, countOf, forceOf, removeUnits, totalCount } from './forces';
import { currentSeason, upgradeEffects } from './queries';
import { EngineError, NEUTRAL, UNIT_TYPES, type ClanId, type GameState, type LogNote, type Owner, type UnitType } from './types';

export function log(state: GameState, data: GameData, text: string, note?: LogNote): void {
  state.log.push({ year: state.year, season: currentSeason(state, data), era: state.era, text, ...(note ? { note } : {}) });
}

/** Change turmoil, clamped to 0..max. Reaching max ends the era when the season ends. */
export function addTurmoil(state: GameState, data: GameData, amount: number, reason: string): void {
  const { max } = data.rules.turmoil;
  const before = state.turmoil;
  state.turmoil = Math.min(max, Math.max(0, state.turmoil + amount));
  const sign = amount >= 0 ? '+' : '';
  log(state, data, `Turmoil ${sign}${amount} (${reason}): ${before} → ${state.turmoil}.`);
  if (state.turmoil >= max && !state.eraEnding) {
    state.eraEnding = true;
    log(state, data, `Turmoil has reached ${max}: Era ${state.era} ends at the end of this season.`);
  }
}

export function seasonName(season: string): string {
  return season.charAt(0).toUpperCase() + season.slice(1);
}

/** Set a province's controller. A castle changing hands raises turmoil (Kyoto more). */
export function setController(state: GameState, data: GameData, province: string, owner: Owner | null): void {
  const prov = state.provinces[province];
  const def = data.provinceById[province];
  if (!prov || !def) throw new EngineError(`Unknown province ${province}`);
  if (prov.controller === owner) return;
  const before = prov.controller;
  prov.controller = owner;
  const who = owner && owner !== NEUTRAL ? data.clans[owner].name : 'nobody';
  log(state, data, `${who} takes control of ${def.name}.`, { kind: 'capture', clan: owner, from: before, place: province, castle: !!def.castle });
  const t = data.rules.turmoil;
  if (def.castle && before !== null && (before !== NEUTRAL || t.neutralCastleCounts)) {
    addTurmoil(state, data, province === data.rules.game.kyoto ? t.kyotoChange : t.castleChange, `${def.name} changed hands`);
  }
}

/** Destroyed clan units go on the Fallen pile. At the pile size: turmoil +1 and the pile empties back to the pools. */
export function addFallen(state: GameState, data: GameData, owner: Owner, unit: UnitType, count: number): void {
  if (owner === NEUTRAL || unit === 'daimyo' || count <= 0) return;
  const pile = (state.fallen[owner] ??= {});
  pile[unit] = (pile[unit] ?? 0) + count;
  const total = Object.values(state.fallen).reduce((n, c) => n + totalCount(c), 0);
  if (total >= data.rules.turmoil.fallenPileSize) {
    state.fallen = {};
    addTurmoil(state, data, data.rules.turmoil.fallenPile, `Fallen pile reached ${total}`);
  }
}

/** Betrayal: the alliance ends, turmoil rises, the betrayer can't ally again until next era. */
export function betray(state: GameState, data: GameData, betrayer: ClanId, reason: string): void {
  const c = state.clans[betrayer];
  const ally = c?.ally;
  if (!c || !ally) return;
  const other = state.clans[ally];
  c.ally = null;
  c.allianceSeasons = 0;
  if (other) {
    other.ally = null;
    other.allianceSeasons = 0;
  }
  c.allianceBarredUntilEra = state.era + 1;
  log(state, data, `${data.clans[betrayer].name} betrays ${data.clans[ally].name} (${reason}). The alliance is broken.`, { kind: 'betrayal', clan: betrayer, other: ally });
  addTurmoil(state, data, data.rules.turmoil.betrayal, 'betrayal');
}

/** Three Arrows: a clan's stacks of `min`+ units can't be routed. */
export function routProof(state: GameState, data: GameData, owner: Owner, stack: number): boolean {
  if (owner === NEUTRAL) return false;
  return upgradeEffects(state, owner, data, 'noRoutStack').some((e) => stack >= (e.min ?? 3));
}

/** Rout every ready unit an owner has at a location (outside battle: events, agendas). Returns how many. */
export function routAll(state: GameState, data: GameData, location: string, owner: Owner): number {
  const ready = { ...(forceOf(state, location, owner)?.ready ?? {}) };
  const n = totalCount(ready);
  if (n === 0 || routProof(state, data, owner, n)) return 0;
  for (const t of UNIT_TYPES) {
    const k = countOf(ready, t);
    if (k > 0) removeUnits(state, location, owner, t, k);
  }
  addUnits(state, location, owner, ready, true);
  return n;
}
