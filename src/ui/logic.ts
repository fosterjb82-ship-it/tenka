// Pure helpers for the board UI: which targets a selection can reach, and
// short labels. No React here, so these are unit-tested directly.

import {
  ownersAt,
  UNIT_TYPES,
  validateAction,
  type Action,
  type ClanId,
  type GameData,
  type GameState,
  type UnitCounts,
  type UnitType,
} from '../engine';

export interface Target {
  to: string;
  action: Action;
  /** Someone else is there: entering starts a battle. */
  battle: boolean;
}

export const UNIT_LETTER: Record<UnitType, string> = {
  daimyo: 'D',
  samurai: 'S',
  ashigaru: 'A',
  cavalry: 'C',
  arquebusier: 'Q',
  ship: '⛵',
};

export function unitsLabel(units: UnitCounts, data: GameData): string {
  return (
    UNIT_TYPES.filter((t) => (units[t] ?? 0) > 0)
      .map((t) => `${units[t]} ${data.units[t].name.toLowerCase()}`)
      .join(', ') || 'nothing'
  );
}

export function countUnits(units: UnitCounts): number {
  return UNIT_TYPES.reduce((n, t) => n + (units[t] ?? 0), 0);
}

function hostile(s: GameState, clan: ClanId, at: string): boolean {
  return ownersAt(s, at).some((o) => o !== clan);
}

/** Provinces the selected units can March to (including Takeda cavalry's 2-step moves). */
export function marchTargets(s: GameState, data: GameData, clan: ClanId, from: string, units: UnitCounts): Target[] {
  if (countUnits(units) === 0) return [];
  const out: Target[] = [];
  const seen = new Set<string>();
  for (const to of data.provinceById[from]?.neighbors ?? []) {
    const action: Action = { type: 'march', clan, from, to, units };
    if (validateAction(s, action, data) === null) {
      out.push({ to, action, battle: hostile(s, clan, to) });
      seen.add(to);
    }
  }
  for (const via of data.provinceById[from]?.neighbors ?? []) {
    for (const to of data.provinceById[via]?.neighbors ?? []) {
      if (to === from || seen.has(to)) continue;
      const action: Action = { type: 'march', clan, from, to, via, units };
      if (validateAction(s, action, data) === null) {
        out.push({ to, action, battle: hostile(s, clan, to) });
        seen.add(to);
      }
    }
  }
  return out;
}

/** Landing provinces for a Sea March, each with the best route (most ships in the first zone, then shortest). */
export function seaMarchTargets(s: GameState, data: GameData, clan: ClanId, from: string, units: UnitCounts): Target[] {
  if (countUnits(units) === 0) return [];
  const ships = (z: string) => s.seaZones[z]?.forces[clan]?.ready.ship ?? 0;
  const starts = (data.provinceById[from]?.seaZones ?? []).filter((z) => ships(z) > 0).sort((a, b) => ships(b) - ships(a));
  const out: Target[] = [];
  const seen = new Set<string>();
  for (const start of starts) {
    const prev = new Map<string, string | null>([[start, null]]);
    const queue = [start];
    while (queue.length) {
      const z = queue.shift() as string;
      const path: string[] = [];
      for (let at: string | null = z; at; at = prev.get(at) ?? null) path.unshift(at);
      for (const to of data.seaZoneById[z]?.coastalProvinces ?? []) {
        if (to === from || seen.has(to)) continue;
        const action: Action = { type: 'seaMarch', clan, from, path, to, units };
        if (validateAction(s, action, data) === null) {
          out.push({ to, action, battle: hostile(s, clan, to) });
          seen.add(to);
        }
      }
      for (const n of data.seaZoneById[z]?.neighbors ?? []) {
        if (!prev.has(n) && ships(n) > 0) {
          prev.set(n, z);
          queue.push(n);
        }
      }
    }
  }
  return out;
}

/** Sea zones the selected ships can move to. */
export function navalTargets(s: GameState, data: GameData, clan: ClanId, from: string, ships: number): Target[] {
  if (ships <= 0) return [];
  return (data.seaZoneById[from]?.neighbors ?? []).flatMap((to) => {
    const action: Action = { type: 'navalMove', clan, from, to, ships };
    return validateAction(s, action, data) === null ? [{ to, action, battle: hostile(s, clan, to) }] : [];
  });
}

/** Total muster cost of a selection. */
export function musterCost(units: UnitCounts, data: GameData): { rice: number; money: number } {
  let rice = 0;
  let money = 0;
  for (const t of UNIT_TYPES) {
    rice += data.units[t].cost.rice * (units[t] ?? 0);
    money += data.units[t].cost.money * (units[t] ?? 0);
  }
  return { rice, money };
}

export function placeName(data: GameData, id: string): string {
  return data.provinceById[id]?.name ?? (data.seaZoneById[id] ? `${id} ${data.seaZoneById[id]?.name}` : id);
}

export function rgb(color: [number, number, number], alpha = 1): string {
  return alpha === 1 ? `rgb(${color.join(',')})` : `rgba(${color.join(',')},${alpha})`;
}
