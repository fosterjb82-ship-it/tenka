import {
  activeClan,
  applyAction,
  createGame,
  defaultData,
  defaultDisband,
  type Action,
  type ClanId,
  type GameData,
  type GameState,
} from '../src/engine';

export const ALL_CLANS = defaultData.seatOrder;

export function newGame(clans: ClanId[] = ALL_CLANS, seed = 1, data: GameData = defaultData): GameState {
  return createGame({ seed, players: clans.map((clan) => ({ clan, controller: 'ai', difficulty: 'normal' })) }, data);
}

/** Simplest legal move for whoever is active: rest, go first, default disband. */
export function passiveAction(s: GameState, data: GameData = defaultData): Action {
  const clan = activeClan(s);
  if (!clan) throw new Error(`Nobody to act during ${s.step}`);
  const d = s.pending[0];
  if (d?.type === 'kyotoFirst') return { type: 'kyotoFirst', clan, goFirst: false };
  if (d?.type === 'disband') return { type: 'disband', clan, removals: defaultDisband(s, data, clan) };
  return { type: 'rest', clan };
}

/** Play passive moves until the predicate holds (or the game ends). */
export function playUntil(s: GameState, done: (s: GameState) => boolean, data: GameData = defaultData): GameState {
  for (let i = 0; i < 10_000 && !done(s) && s.step !== 'gameOver'; i++) s = applyAction(s, passiveAction(s, data), data);
  return s;
}

/** Play through the rest of the current season. */
export function finishSeason(s: GameState, data: GameData = defaultData): GameState {
  const { year, seasonIndex } = s;
  return playUntil(s, (x) => x.year !== year || x.seasonIndex !== seasonIndex, data);
}

/** Mutable copy for building test positions. */
export function edit(s: GameState, f: (s: GameState) => void): GameState {
  const c = structuredClone(s);
  f(c);
  return c;
}
