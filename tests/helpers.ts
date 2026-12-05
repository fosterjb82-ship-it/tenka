import {
  activeClan,
  applyAction,
  createGame,
  defaultData,
  defaultResponse,
  type Action,
  type ClanId,
  type GameData,
  type GameOptions,
  type GameState,
} from '../src/engine';

export const ALL_CLANS = defaultData.seatOrder;

/** A game for core-rules tests: no cards or events unless asked for. */
export function newGame(
  clans: ClanId[] = ALL_CLANS,
  seed = 1,
  data: GameData = defaultData,
  options: Partial<GameOptions> = { cards: false, events: false },
): GameState {
  return createGame({ seed, players: clans.map((clan) => ({ clan, controller: 'ai', difficulty: 'normal' })), options }, data);
}

/** A game with every system on (cards, events), settled past the opening draft. */
export function fullGame(clans: ClanId[] = ALL_CLANS, seed = 1, data: GameData = defaultData): GameState {
  return settle(newGame(clans, seed, data, {}), (s) => s.pending[0]?.type !== 'draftPick', data);
}

/** Simplest legal move for whoever is active: rest, or the default answer to a decision (Kyoto: keep the order). */
export function passiveAction(s: GameState, data: GameData = defaultData): Action {
  const clan = activeClan(s);
  if (!clan) throw new Error(`Nobody to act during ${s.step}`);
  const d = s.pending[0];
  if (d?.type === 'kyotoFirst') return { type: 'kyotoFirst', clan, goFirst: false };
  if (d) return defaultResponse(s, data);
  return { type: 'rest', clan };
}

/** Answer pending decisions with defaults until none are left (or `stop` says to). */
export function settle(s: GameState, stop: (s: GameState) => boolean = () => false, data: GameData = defaultData): GameState {
  while (s.pending.length > 0 && !stop(s)) s = applyAction(s, defaultResponse(s, data), data);
  return s;
}

/** Make `clan` the active player at the start of a fresh Spring turn (for tests). */
export function turnOf(s: GameState, clan: ClanId): GameState {
  return edit(s, (x) => {
    x.order = [clan, ...x.order.filter((c) => c !== clan)];
    x.turnIndex = 0;
  });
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

/**
 * Find an RNG state under which `action` leads (after default answers to any
 * decisions) to a result `want` accepts. Returns the state right after the
 * action, with decisions still pending, so tests can answer them by hand.
 */
export function rig(
  s: GameState,
  action: Action,
  want: (settled: GameState) => boolean,
  data: GameData = defaultData,
): GameState {
  for (let r = 1; r < 20_000; r++) {
    const after = applyAction(edit(s, (x) => void (x.rng = r)), action, data);
    if (want(settle(after, undefined, data))) return after;
  }
  throw new Error('No RNG state gives the wanted result');
}

export function lastBattleWinner(s: GameState): 'attacker' | 'defender' | null {
  const line = [...s.log].reverse().find((l) => / wins the battle/.test(l.text));
  if (!line) return null;
  return line.text.startsWith('The neutral') ? 'defender' : 'attacker';
}
