// Game controller for the UI: holds the state, applies actions, runs AI
// clans with a delay, and autosaves to localStorage.

import { useCallback, useEffect, useRef, useState } from 'react';
import { aiAction } from '../ai/ai';
import { activeClan, applyAction, defaultData as data, EngineError, type Action, type Battle, type ClanId, type GameState, type Season } from '../engine';

const SAVE_KEY = 'tenka.save.v1';

export interface SaveFile {
  format: 'tenka-save';
  version: 1;
  savedAt: string;
  game: GameState;
}

export function readAutosave(): GameState | null {
  try {
    const raw = localStorage.getItem(SAVE_KEY);
    return raw ? parseSave(raw) : null;
  } catch {
    return null;
  }
}

export function parseSave(raw: string): GameState {
  const f = JSON.parse(raw) as Partial<SaveFile>;
  if (f.format !== 'tenka-save' || f.version !== 1 || !f.game) {
    throw new Error('Not a Tenka save file');
  }
  if ((f.game.version as number) !== 2) throw new Error('This save is from an older version of Tenka and can no longer be loaded');
  return f.game;
}

export function serializeSave(game: GameState): string {
  const f: SaveFile = { format: 'tenka-save', version: 1, savedAt: new Date().toISOString(), game };
  return JSON.stringify(f);
}

export function download(filename: string, text: string, type = 'application/json'): void {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** Who to show the game for: the first human clan (hot-seat comes later). */
export function humanClan(game: GameState): ClanId | null {
  return game.seats.find((c) => game.clans[c]?.controller === 'human') ?? null;
}

const QUICK = new Set(['draftPick', 'tactic', 'keepCard', 'allianceExit']);
const MAP_MOVES = new Set<Action['type']>(['march', 'seaMarch', 'navalMove', 'muster', 'fortify']);
/** AI answers that don't need to be watched. */
function isQuick(s: GameState): boolean {
  return QUICK.has(s.pending[0]?.type ?? '');
}

/** A moment play stops for until the player presses Continue. */
export type Hold = { kind: 'battle'; battle: Battle } | { kind: 'event'; event: string; season: Season; year: number } | { kind: 'story'; title: string };

/** A game already under way (it has a story to tell), as when a save is continued. */
export function underway(game: GameState): boolean {
  return game.step !== 'gameOver' && game.log.some((l) => l.note && l.note.kind !== 'event');
}

/** What the step from `prev` to `next` should stop for: other clans' battles (yours get the corner card) and each new season card. */
export function holdsFor(prev: GameState, next: GameState, me: ClanId | null): Hold[] {
  const out: Hold[] = [];
  for (const entry of next.log.slice(prev.log.length)) {
    const n = entry.note;
    if (n?.kind === 'event') out.push({ kind: 'event', event: n.event, season: entry.season, year: entry.year });
    if (n?.kind === 'battle' && next.lastBattle) {
      const b = next.lastBattle;
      const mine = me && (b.attacker === me || b.defender === me || b.supporters.some((x) => x.clan === me));
      if (!mine) out.push({ kind: 'battle', battle: b });
    }
  }
  return out;
}

export function useGame(initial: GameState) {
  const [game, setGame] = useState(initial);
  const [error, setError] = useState<string | null>(null);
  const [aiDelay, setAiDelay] = useState(500);
  const [paused, setPaused] = useState(false);
  const gameRef = useRef(game);
  gameRef.current = game;
  /** The last move an AI clan made on the map (for watching its turns). */
  const [lastMove, setLastMove] = useState<{ clan: ClanId; action: Action } | null>(null);
  /** The last finished battle the human took part in (AI battles that follow at once don't hide it). */
  const [myBattle, setMyBattle] = useState<Battle | null>(null);
  /** Moments waiting for Continue; AI play stops while any are left. */
  const [holds, setHolds] = useState<Hold[]>(() => (underway(initial) ? [{ kind: 'story', title: 'The story so far' }] : []));
  const addHold = useCallback((h: Hold) => setHolds((old) => [h, ...old]), []);
  const release = useCallback(() => setHolds((h) => h.slice(1)), []);
  const noteBattle = (prev: GameState, next: GameState) => {
    const b = next.lastBattle;
    if (!b || b === prev.lastBattle || b.id === prev.lastBattle?.id) return;
    const me = humanClan(next);
    if (me && (b.attacker === me || b.defender === me || b.supporters.some((x) => x.clan === me))) setMyBattle(b);
  };

  const apply = useCallback((action: Action) => {
    try {
      const next = applyAction(gameRef.current, action, data);
      noteBattle(gameRef.current, next);
      const h = holdsFor(gameRef.current, next, humanClan(next));
      if (h.length) setHolds((old) => [...old, ...h]);
      gameRef.current = next;
      setGame(next);
      setError(null);
      return true;
    } catch (e) {
      if (e instanceof EngineError) {
        setError(e.message);
        return false;
      }
      throw e;
    }
  }, []);

  // AI clans act (and answer their decisions) on their own.
  useEffect(() => {
    if (paused || holds.length || game.step === 'gameOver') return;
    const who = activeClan(game);
    if (!who || game.clans[who]?.controller !== 'ai') return;
    const timer = setTimeout(() => {
      let s = gameRef.current;
      // Instant mode plays AI moves in a batch until a human must act.
      // Card choices (draft picks, tactics, keeping a card) never wait.
      const batch = aiDelay === 0 ? 500 : 1;
      for (let i = 0, moves = 0; moves < batch && i < 1000; i++) {
        const c = activeClan(s);
        if (s.step === 'gameOver' || !c || s.clans[c]?.controller !== 'ai') break;
        if (!isQuick(s)) moves++;
        const a = aiAction(s, data);
        const before = s;
        s = applyAction(s, a, data);
        noteBattle(before, s);
        if (MAP_MOVES.has(a.type)) setLastMove({ clan: c, action: a });
        const h = holdsFor(before, s, humanClan(s));
        if (h.length) {
          setHolds((old) => [...old, ...h]);
          break;
        }
        if (aiDelay > 0 && moves > 0 && !isQuick(s)) break;
      }
      gameRef.current = s;
      setGame(s);
    }, isQuick(game) ? 0 : aiDelay);
    return () => clearTimeout(timer);
  }, [game, aiDelay, paused, holds.length]);

  useEffect(() => {
    try {
      localStorage.setItem(SAVE_KEY, serializeSave(game));
    } catch {
      // Storage full or unavailable: the file export still works.
    }
  }, [game]);

  return { game, apply, error, setError, aiDelay, setAiDelay, paused, setPaused, load: setGame, lastMove, myBattle, holds, release, addHold };
}
