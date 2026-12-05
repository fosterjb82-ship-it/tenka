// Default answers to pending decisions: cheapest casualties, reroll misses,
// stay out of other clans' battles, retreat toward your own territory, draft,
// play and keep the highest-value card, accept alliances unless the proposer leads. Used by
// headless sims and tests, and as the AI's fallback until M5.

import { currentBattle, defaultCasualties, playableTactics, sideMods, sideUnits } from './battle';
import { bestCard } from './cards';
import { defaultRerolls } from './combat';
import type { GameData } from './data';
import { unitsAt } from './forces';
import { defaultDisband } from './flow';
import { clanState, provinceLeaders } from './queries';
import type { Action, GameState } from './types';
import { EngineError } from './types';

export function defaultResponse(state: GameState, data: GameData): Action {
  const d = state.pending[0];
  if (!d) throw new EngineError('No decision is pending');
  switch (d.type) {
    case 'kyotoFirst':
      return { type: 'kyotoFirst', clan: d.clan, goFirst: true };
    case 'disband':
      return { type: 'disband', clan: d.clan, removals: defaultDisband(state, data, d.clan) };
    case 'support':
      return { type: 'support', clan: d.clan, side: null };
    case 'reroll': {
      const b = currentBattle(state);
      return { type: 'reroll', clan: d.clan, dice: defaultRerolls(data, b.dice[d.side], sideMods(state, data, b, d.side)) };
    }
    case 'casualties': {
      const b = currentBattle(state);
      return { type: 'casualties', clan: d.clan, picks: defaultCasualties(sideUnits(state, data, b, d.side), d.count, data) };
    }
    case 'retreat': {
      const own = d.options.filter((o) => state.provinces[o]?.controller === d.clan);
      const best = [...(own.length ? own : d.options)].sort((a, b) => unitsAt(state, b, d.clan) - unitsAt(state, a, d.clan));
      return { type: 'retreat', clan: d.clan, to: best[0] as string };
    }
    case 'draftPick':
      return { type: 'draftPick', clan: d.clan, card: bestCard(data, state.draft?.packets[d.clan] ?? []) as string };
    case 'tactic': {
      // Best card by value, keeping Lightning Strike for Kyoto or a home castle.
      const b = currentBattle(state);
      const special = b.location === data.rules.game.kyoto || state.seats.some((c) => data.clans[c].home === b.location);
      const cards = playableTactics(state, data, b, d.side, d.clan).filter((c) => special || !c.startsWith('lightning_strike'));
      return { type: 'tactic', clan: d.clan, card: bestCard(data, cards) };
    }
    case 'keepCard':
      return { type: 'keepCard', clan: d.clan, card: bestCard(data, clanState(state, d.clan).hand) };
    case 'allianceOffer':
      return { type: 'allianceOffer', clan: d.clan, accept: !provinceLeaders(state).includes(d.from) };
    case 'allianceExit':
      return { type: 'allianceExit', clan: d.clan, leave: false };
  }
}
