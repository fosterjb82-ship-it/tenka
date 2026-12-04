import type { GameData } from './data';
import { currentSeason } from './queries';
import type { GameState } from './types';

export function log(state: GameState, data: GameData, text: string): void {
  state.log.push({ year: state.year, season: currentSeason(state, data), era: state.era, text });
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
