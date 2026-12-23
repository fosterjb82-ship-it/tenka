import { describe, expect, it } from 'vitest';
import { aiAction } from '../src/ai/ai';
import { applyAction, createGame, defaultData as data, type GameState } from '../src/engine';
import { storyText, tellStory } from '../src/ui/story';
import { holdsFor, underway } from '../src/ui/useGame';
import { ALL_CLANS } from './helpers';

function playToEnd(seed: number): GameState {
  let s = createGame({ seed, players: ALL_CLANS.map((clan) => ({ clan, controller: 'ai' as const, difficulty: 'normal' as const })) }, data);
  while (s.step !== 'gameOver') s = applyAction(s, aiAction(s, data), data);
  return s;
}

describe('pauses for the player', () => {
  it('stops for each season card and for battles you were not in', () => {
    let s = createGame({ seed: 3, players: ALL_CLANS.map((clan) => ({ clan, controller: 'ai' as const, difficulty: 'normal' as const })) }, data);
    const kinds: string[] = [];
    let mineSeen = false;
    for (let i = 0; i < 600 && s.step !== 'gameOver'; i++) {
      const next = applyAction(s, aiAction(s, data), data);
      for (const h of holdsFor(s, next, 'oda')) {
        kinds.push(h.kind);
        if (h.kind === 'battle') expect([h.battle.attacker, h.battle.defender]).not.toContain('oda');
      }
      if (next.lastBattle && next.lastBattle !== s.lastBattle && [next.lastBattle.attacker, next.lastBattle.defender].includes('oda')) mineSeen = true;
      s = next;
    }
    expect(kinds).toContain('event');
    expect(kinds).toContain('battle');
    expect(mineSeen).toBe(true); // Oda fought too, and those battles were not held
  });
});

describe('chronicle', () => {
  const s = playToEnd(11);
  const chapters = tellStory(s, data, 'oda');
  const text = storyText(chapters);

  it('tells the game era by era, from the prologue to the victory', () => {
    expect(chapters[0]?.title).toBe('Prologue');
    expect(chapters.some((c) => c.title.startsWith('Era I:'))).toBe(true);
    expect(text).toMatch(/So ended the first era/);
    expect(text).toMatch(/the wars came to an end/);
    expect(text).toMatch(/your house/i);
    expect(text).not.toMatch(/undefined|\[object/);
  });

  it('is the same every time for the same game, and a story so far for a game under way', () => {
    expect(storyText(tellStory(s, data, 'oda'))).toBe(text);
    expect(underway(s)).toBe(false); // finished
    const mid = { ...s, step: 'actions' as const, log: s.log.slice(0, Math.floor(s.log.length / 2)) };
    expect(underway(mid)).toBe(true);
    expect(storyText(tellStory(mid, data, 'oda'))).not.toMatch(/the wars came to an end/);
  });
});
