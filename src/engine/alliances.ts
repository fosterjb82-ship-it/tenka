// Alliances (spec section 11): Form Alliance, the target's answer, and
// peaceful exits in Winter. Betrayal lives in util.betray.

import type { GameData } from './data';
import { clanState } from './queries';
import { EngineError, type ClanId, type GameState } from './types';
import { log } from './util';

/** Why `clan` can't propose to `target` now, or null if it can. */
export function allianceBlock(state: GameState, data: GameData, clan: ClanId, target: ClanId): string | null {
  const a = state.clans[clan];
  const b = state.clans[target];
  if (!a || !b) return 'That clan is not in this game';
  if (clan === target) return "A clan can't ally with itself";
  if (a.ally) return `${data.clans[clan].name} is already allied`;
  if (b.ally) return `${data.clans[target].name} is already allied`;
  if (a.allianceBarredUntilEra > state.era) return `${data.clans[clan].name} can't form an alliance until Era ${a.allianceBarredUntilEra} (betrayal)`;
  return null;
}

/** Form Alliance action: the target answers with an allianceOffer decision. */
export function proposeAlliance(state: GameState, data: GameData, clan: ClanId, target: ClanId): void {
  const block = allianceBlock(state, data, clan, target);
  if (block) throw new EngineError(block);
  log(state, data, `${data.clans[clan].name} proposes an alliance to ${data.clans[target].name}.`);
  state.pending.push({ type: 'allianceOffer', clan: target, from: clan });
}

export function resolveAllianceOffer(state: GameState, data: GameData, clan: ClanId, from: ClanId, accept: boolean): void {
  if (!accept) {
    log(state, data, `${data.clans[clan].name} refuses the alliance.`);
    return;
  }
  if (allianceBlock(state, data, from, clan)) {
    log(state, data, `The alliance can no longer be formed.`);
    return;
  }
  const a = clanState(state, from);
  const b = clanState(state, clan);
  a.ally = clan;
  b.ally = from;
  a.allianceSeasons = 0;
  b.allianceSeasons = 0;
  log(state, data, `${data.clans[from].name} and ${data.clans[clan].name} form an alliance.`, { kind: 'alliance', clan: from, other: clan });
}

/** Winter: each allied clan may end its alliance peacefully. */
export function alliancesStep(state: GameState): void {
  for (const clan of state.order) {
    if (state.clans[clan]?.ally) state.pending.push({ type: 'allianceExit', clan });
  }
}

export function resolveAllianceExit(state: GameState, data: GameData, clan: ClanId, leave: boolean): void {
  const c = clanState(state, clan);
  const ally = c.ally;
  if (!leave || !ally) return;
  c.ally = null;
  const other = clanState(state, ally);
  other.ally = null;
  c.allianceSeasons = 0;
  other.allianceSeasons = 0;
  // The former ally no longer has an alliance to leave.
  state.pending = [state.pending[0]!, ...state.pending.slice(1).filter((d) => !(d.type === 'allianceExit' && d.clan === ally))];
  log(state, data, `${data.clans[clan].name} ends its alliance with ${data.clans[ally].name} peacefully.`);
}
