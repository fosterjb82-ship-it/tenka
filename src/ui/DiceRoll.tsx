// Rolling the dice on screen. The engine has already rolled them; the player
// sees them face down until they click to roll (their own battles) or until
// they roll by themselves (other clans' battles). They tumble for a moment,
// then land on the real faces, and only then does the result show.

import { useEffect, useState, useSyncExternalStore, type ReactNode } from 'react';
import { dieResult, type Battle, type ClanId, type Die, type GameData, type GameState, type Side } from '../engine';
import { audio } from './audio/audio';
import { UnitIcon } from './UnitIcon';
import { humanClan } from './useGame';

export const ROLL_MS = 1300;

type Phase = 'none' | 'waiting' | 'rolling' | 'shown';
const rolling = new Set<number>();
const shown = new Set<number>();
const listeners = new Set<() => void>();
let version = 0;
const emit = () => { version++; listeners.forEach((l) => l()); };
const subscribe = (l: () => void) => { listeners.add(l); return () => listeners.delete(l); };

/** For tests and new games: forget which battles were rolled. */
export function resetDice(): void {
  rolling.clear();
  shown.clear();
  emit();
}

export function sideOf(b: Battle, clan: ClanId | null): Side | null {
  if (!clan) return null;
  if (b.attacker === clan) return 'attacker';
  if (b.defender === clan) return 'defender';
  return b.supporters.find((s) => s.clan === clan)?.side ?? null;
}

function phaseOf(b: Battle | null): Phase {
  if (!b || b.dice.attacker.length + b.dice.defender.length === 0) return 'none';
  if (shown.has(b.id)) return 'shown';
  return rolling.has(b.id) ? 'rolling' : 'waiting';
}

/** Mark a battle's dice as already seen (a battle that was over before this screen opened). */
export function markRolled(id: number): void {
  if (!shown.has(id)) { shown.add(id); emit(); }
}

/** Where this battle's dice are on screen, and a way to roll them. */
export function useDice(game: GameState, b: Battle | null): { phase: Phase; roll: () => void; mine: boolean } {
  useSyncExternalStore(subscribe, () => version, () => version);
  const phase = phaseOf(b);
  const me = humanClan(game);
  const side = b ? sideOf(b, me) : null;
  const roll = () => {
    if (!b || phaseOf(b) !== 'waiting') return;
    rolling.add(b.id);
    emit();
    audio.play('dice');
    const id = b.id;
    const outcome = b.outcome;
    setTimeout(() => {
      rolling.delete(id);
      shown.add(id);
      emit();
      // The result sound waits for the dice to land.
      if (outcome) audio.play(side ? (outcome.winner === side ? 'battleWon' : 'battleLost') : 'battleOver');
    }, ROLL_MS);
  };
  return { phase, roll, mine: side !== null };
}

/** Other clans' dice roll by themselves a moment after they appear. */
export function useAutoRoll(game: GameState, b: Battle | null): void {
  const { phase, roll, mine } = useDice(game, b);
  useEffect(() => {
    if (phase !== 'waiting' || mine) return;
    const t = setTimeout(roll, 450);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase, mine, b?.id]);
}

/** Shows its children only once the dice are on the table (or there are none yet). */
export function AfterRoll({ game, b, children }: { game: GameState; b: Battle | null; children: ReactNode }) {
  const { phase } = useDice(game, b);
  return phase === 'waiting' || phase === 'rolling' ? null : <>{children}</>;
}

/** Dice that are still face down, or tumbling. */
export function HiddenDice({ data, dice, phase }: { data: GameData; dice: Die[]; phase: Phase }) {
  const [tick, setTick] = useState(0);
  useEffect(() => {
    if (phase !== 'rolling') return;
    const t = setInterval(() => setTick((n) => n + 1), 70);
    return () => clearInterval(t);
  }, [phase]);
  return (
    <span className="dice">
      {dice.map((d, i) => {
        if (phase !== 'rolling') return <span key={i} className="die face-down" title="Not rolled yet">?</span>;
        const face = 1 + ((tick * 7 + i * 3 + Math.floor(Math.random() * 6)) % 6);
        return (
          <span key={i} className={`die tumbling ${dieResult(data, d.unit, face)}`} style={{ animationDelay: `${(i % 5) * -60}ms` }}>
            <UnitIcon type={d.unit} size={10} className="die-unit" />{face}
          </span>
        );
      })}
    </span>
  );
}

/** The big roll button, or the "rolling…" note while the dice tumble. */
export function RollButton({ game, b }: { game: GameState; b: Battle }) {
  const { phase, roll, mine } = useDice(game, b);
  useAutoRoll(game, b);
  if (phase === 'waiting' && mine) {
    return (
      <div className="roll-cta">
        <button className="primary roll-btn" autoFocus onClick={roll}>🎲 Roll the dice!</button>
      </div>
    );
  }
  if (phase === 'rolling' || phase === 'waiting') return <div className="roll-cta"><span className="rolling-note">The dice are rolling…</span></div>;
  return null;
}
