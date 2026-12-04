// Placeholder AI (the real rule-based AI arrives in M5): grab empty
// neighbouring provinces, attack when the odds are good, muster when
// affordable, otherwise rest. Answers decisions with the engine defaults.

import {
  activeClan,
  areAllied,
  clanState,
  controlledCastles,
  defaultData,
  defaultResponse,
  estimateBattle,
  NEUTRAL,
  ownersAt,
  poolRemaining,
  UNIT_TYPES,
  upkeepBill,
  type Action,
  type ClanId,
  type GameData,
  type GameState,
  type UnitCounts,
} from '../engine';

export function botAction(s: GameState, data: GameData = defaultData): Action {
  if (s.pending.length) return defaultResponse(s, data);
  const clan = activeClan(s) as ClanId;
  const c = clanState(s, clan);
  const mine = Object.keys(s.provinces).filter((p) => s.provinces[p]?.forces[clan]?.ready);

  let best: { action: Action; score: number } | null = null;
  for (const from of mine) {
    const army: UnitCounts = { ...(s.provinces[from]?.forces[clan]?.ready ?? {}) };
    const movable = UNIT_TYPES.reduce((n, t) => n + (t === 'daimyo' ? 0 : (army[t] ?? 0)), 0);
    if (movable === 0) continue;
    for (const to of data.provinceById[from]?.neighbors ?? []) {
      const owners = ownersAt(s, to).filter((o) => o !== clan);
      const def = data.provinceById[to]!;
      if (owners.some((o) => o !== NEUTRAL && areAllied(s, clan, o))) continue;
      if (owners.length === 0) {
        if (s.provinces[to]?.controller === clan) continue;
        const one = (['ashigaru', 'samurai', 'cavalry'] as const).find((t) => (army[t] ?? 0) > 0);
        if (!one || movable < 2) continue;
        const score = 1 + def.rice + def.money + (def.castle ? 2 : 0);
        if (!best || score > best.score) best = { action: { type: 'march', clan, from, to, units: { [one]: 1 } }, score };
      } else {
        const odds = estimateBattle(s, data, { attacker: clan, location: to, army }, 100).attackerWins;
        if (odds < 0.65) continue;
        const score = 3 + odds * 3 + (to === data.rules.game.kyoto ? 5 : 0) + (def.castle ? 2 : 0);
        if (!best || score > best.score) best = { action: { type: 'march', clan, from, to, units: army }, score };
      }
    }
  }
  if (best) return best.action;

  const castle = controlledCastles(s, clan, data)[0];
  const bill = upkeepBill(s, clan, data);
  const pool = poolRemaining(s, clan, data);
  if (castle && pool.samurai > 0 && c.rice >= bill.rice + 4) {
    return { type: 'muster', clan, province: castle, units: { samurai: 1 } };
  }
  if (castle && pool.ashigaru > 0 && c.rice >= bill.rice + 2) {
    return { type: 'muster', clan, province: castle, units: { ashigaru: 1 } };
  }
  return { type: 'rest', clan };
}
