// Default answers to pending decisions: cheapest casualties, reroll misses,
// stay out of other clans' battles, retreat toward your own territory. Used by
// headless sims and tests, and as the AI's fallback until M5.

import { currentBattle, defaultCasualties, sideUnits } from './battle';
import { defaultRerolls } from './combat';
import type { GameData } from './data';
import { unitsAt } from './forces';
import { defaultDisband } from './flow';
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
      return { type: 'reroll', clan: d.clan, dice: defaultRerolls(data, b.dice[d.side]) };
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
  }
}
