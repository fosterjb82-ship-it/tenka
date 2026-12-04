// Victory checks (spec section 10).

import type { GameData } from './data';
import { clanState, controlledCastles, controlledProvinces, kyotoHolder } from './queries';
import type { ClanId, GameState, Victory } from './types';

/** Domination: Kyoto + N other provinces, checked at the end of every season. */
export function checkDomination(state: GameState, data: GameData): Victory | null {
  const holder = kyotoHolder(state, data);
  if (!holder || clanState(state, holder).outOfKyotoRace) return null;
  const others = controlledProvinces(state, holder).filter((id) => id !== data.rules.game.kyoto).length;
  if (others >= data.rules.game.dominationProvinces) {
    return {
      clan: holder,
      type: 'domination',
      reason: `controls Kyoto and ${others} other provinces`,
    };
  }
  return null;
}

/**
 * Final result when the game ends: the Kyoto holder wins (Shogunate); otherwise
 * most provinces, then most castles, then most money. A tie after that goes to
 * the earliest seat (demo default: the spec allows only one winner).
 */
export function finalVictory(state: GameState, data: GameData): Victory {
  const holder = kyotoHolder(state, data);
  if (holder && !clanState(state, holder).outOfKyotoRace) {
    return { clan: holder, type: 'shogunate', reason: 'holds Kyoto when the game ends' };
  }
  const score = (c: ClanId) => [
    controlledProvinces(state, c).length,
    controlledCastles(state, c, data).length,
    clanState(state, c).money,
  ];
  let best = state.seats[0] as ClanId;
  for (const c of state.seats.slice(1)) {
    const a = score(c);
    const b = score(best);
    for (let i = 0; i < a.length; i++) {
      if ((a[i] ?? 0) !== (b[i] ?? 0)) {
        if ((a[i] ?? 0) > (b[i] ?? 0)) best = c;
        break;
      }
    }
  }
  const [prov, castles, money] = score(best);
  return {
    clan: best,
    type: 'provinces',
    reason: `nobody holds Kyoto; most provinces (${prov}, ${castles} castles, ${money} money)`,
  };
}
