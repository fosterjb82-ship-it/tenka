import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import type { Battle, ClanId, GameState } from '../../engine';
import { defaultData as data } from '../../engine';
import { audio } from './audio';
import { battleCue, cuesFor } from './cues';

function useAudioSettings() {
  return useSyncExternalStore(
    (l) => audio.subscribe(l),
    () => audio.settings,
  );
}

/** Music and sound toggles with volume sliders. */
export function AudioControls() {
  const s = useAudioSettings();
  return (
    <div className="audio-controls small">
      <button className={s.music ? 'on' : ''} title="Music" onClick={() => { audio.unlock(); audio.update({ music: !s.music }); }}>♪ Music</button>
      <input type="range" min={0} max={1} step={0.05} value={s.musicVolume} aria-label="Music volume" disabled={!s.music}
        onChange={(e) => audio.update({ musicVolume: Number(e.target.value) })} />
      <button className={s.sfx ? 'on' : ''} title="Sound effects" onClick={() => { audio.unlock(); audio.update({ sfx: !s.sfx }); audio.play('coins'); }}>🔊 Sounds</button>
      <input type="range" min={0} max={1} step={0.05} value={s.sfxVolume} aria-label="Sound effects volume" disabled={!s.sfx}
        onChange={(e) => audio.update({ sfxVolume: Number(e.target.value) })} onPointerUp={() => audio.play('card')} />
    </div>
  );
}

/** Starts audio on the first click or key press anywhere (browsers require one). */
export function useAudioUnlock(): void {
  useEffect(() => {
    const go = () => audio.unlock();
    window.addEventListener('pointerdown', go);
    window.addEventListener('keydown', go);
    return () => {
      window.removeEventListener('pointerdown', go);
      window.removeEventListener('keydown', go);
    };
  }, []);
}

function sideOf(b: Battle, me: ClanId): 'attacker' | 'defender' | null {
  if (b.attacker === me) return 'attacker';
  if (b.defender === me) return 'defender';
  return b.supporters.find((s) => s.clan === me)?.side ?? null;
}

/** War music lingers this long after the player's battle ends. */
const WAR_HOLD_MS = 8000;

/**
 * Plays sounds for what just happened in the game and sets the music's mood:
 * war while the player is fighting (or about to), peace otherwise.
 */
const ON_SCREEN = new Set(['dice', 'battleWon', 'battleLost', 'battleOver']);

export function useGameAudio(game: GameState, me: ClanId | null, aboutToAttack: boolean): void {
  const seen = useRef(game.log.length);
  const seenBattle = useRef(game.lastBattle?.id ?? 0);
  const [warUntil, setWarUntil] = useState(0);

  useEffect(() => {
    const fresh = game.log.slice(seen.current);
    seen.current = game.log.length;
    if (!fresh.length) return;
    let won: boolean | null = null;
    const b = game.lastBattle;
    if (b && b.id > seenBattle.current) {
      seenBattle.current = b.id;
      const side = me ? sideOf(b, me) : null;
      if (side && b.outcome) {
        won = b.outcome.winner === side;
        setWarUntil(Date.now() + WAR_HOLD_MS);
      }
    }
    // Dice and battle results sound when the dice land on screen (see DiceRoll), not when the engine rolls them.
    audio.playAll(battleCue(cuesFor(fresh, me ? data.clans[me].name : null), won).filter((c) => !ON_SCREEN.has(c)));
  }, [game, me]);

  const myBattle = !!me && !!game.battle && sideOf(game.battle, me) !== null;
  const war = myBattle || aboutToAttack;
  useEffect(() => {
    if (war) {
      audio.setMood('war');
      return;
    }
    const wait = warUntil - Date.now();
    if (wait <= 0) {
      audio.setMood('peace');
      return;
    }
    const t = setTimeout(() => audio.setMood('peace'), wait);
    return () => clearTimeout(t);
  }, [war, warUntil]);

  // Back to peace when leaving the game.
  useEffect(() => () => audio.setMood('peace'), []);
}
