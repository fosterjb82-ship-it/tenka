import { describe, expect, it } from 'vitest';
import { aiAction } from '../src/ai/ai';
import { applyAction, defaultData as data, type GameState, type LogNote } from '../src/engine';
import { reportSince } from '../src/ui/chronicle';
import { ART_KEYS, artKey, hasArt } from '../src/ui/art';
import { edit, fullGame, newGame } from './helpers';

const withNotes = (notes: LogNote[]): GameState =>
  edit(newGame(), (x) => {
    x.log = notes.map((note, i) => ({ year: 1, season: 'spring', era: 1, text: `line ${i}`, note }));
  });

describe('since-your-last-turn report', () => {
  it('lists other clans’ castles, battles and upgrades, flags what hurts you, and leaves out your own deeds', () => {
    const s = withNotes([
      { kind: 'capture', clan: 'takeda', from: 'oda', place: 'mino', castle: true },
      { kind: 'capture', clan: 'oda', from: null, place: 'ise', castle: false },
      { kind: 'capture', clan: 'uesugi', from: null, place: 'etchu', castle: false },
      { kind: 'capture', clan: 'uesugi', from: null, place: 'kozuke', castle: true },
      { kind: 'battle', place: 'owari', attacker: 'takeda', defender: 'oda', winner: 'oda' },
      { kind: 'battle', place: 'omi', attacker: 'oda', defender: 'neutral', winner: 'oda' },
      { kind: 'develop', clan: 'mori', card: 'mint_1' },
      { kind: 'develop', clan: 'oda', card: 'granary_1' },
      { kind: 'betrayal', clan: 'tokugawa', other: 'oda' },
    ]);
    const items = reportSince(s, data, 0, 'oda');
    const texts = items.map((i) => i.text);
    expect(texts).toContain('Takeda took Mino castle from you');
    expect(texts).toContain('Uesugi took Kōzuke castle');
    expect(texts).toContain('You held Owari against Takeda');
    expect(texts).toContain('Mōri developed Mint');
    expect(texts).toContain('Tokugawa betrayed you');
    expect(texts.some((t) => /Etch/.test(t))).toBe(true); // plain provinces, grouped
    expect(texts.some((t) => /Ise|Granary|Ōmi/.test(t))).toBe(false); // Oda's own
    expect(items.find((i) => i.kind === 'capture' && i.place === 'mino')?.bad).toBe(true);
    expect(items.find((i) => i.kind === 'battle')?.good).toBe(true);
    expect(items.find((i) => i.kind === 'develop')?.card).toBe('mint_1');
    expect(reportSince(s, data, s.log.length, 'oda')).toEqual([]);
  });

  it('real games put notes on captures and battles', () => {
    let s = fullGame();
    for (let i = 0; i < 400 && s.step !== 'gameOver'; i++) s = applyAction(s, aiAction(s, data), data);
    const kinds = new Set(s.log.flatMap((l) => (l.note ? [l.note.kind] : [])));
    expect(kinds).toContain('capture');
    expect(kinds).toContain('battle');
    expect(reportSince(s, data, 0, 'oda').length).toBeGreaterThan(0);
  });
});

describe('artwork', () => {
  it('every card, season event and action has a picture', () => {
    for (const id of Object.keys(data.cards)) expect(hasArt(id), id).toBe(true);
    for (const id of Object.keys(data.events)) expect(hasArt(id), id).toBe(true);
    for (const k of ['march', 'seaMarch', 'sail', 'muster', 'fortify', 'trade', 'develop', 'alliance', 'rest']) expect(ART_KEYS, k).toContain(`act_${k}`);
    expect(artKey('spear_wall_3')).toBe('spear_wall');
  });
});
