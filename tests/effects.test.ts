import { describe, expect, it } from 'vitest';
import { createGame, defaultData as data } from '../src/engine';
import { activeEffects } from '../src/ui/effects';
import { ALL_CLANS } from './helpers';

describe('effects in force', () => {
  const base = () => createGame({ seed: 1, players: ALL_CLANS.map((clan) => ({ clan, controller: 'ai' as const, difficulty: 'normal' as const })) }, data);

  it('lists nothing when no season card is in force', () => {
    const s = base();
    s.mods.season = { ...s.mods.season, noMarchInto: [], noSea: false, peasantLevy: 0, marketDiscount: 0, roninForHire: 0, harshWinter: 0, upkeepDiscount: 0, famine: false };
    s.mods.harvest = { riceProvinceBonus: 0, ricePenalty: 0 };
    s.mods.year = { tradeBonus: 0 };
    s.mods.nextSpring = { noMarchInto: [] };
    expect(activeEffects(s, data)).toEqual([]);
  });

  it('names the card behind each effect, and how long it lasts', () => {
    const s = base();
    s.mods.harvest.ricePenalty = 1;
    s.mods.season.noSea = true;
    s.log.push({ year: 1, season: 'spring', era: 1, text: 'Event: Late Frost.', note: { kind: 'event', event: 'late_frost' } });
    const fx = activeEffects(s, data);
    const frost = fx.find((e) => e.key === 'harvestRicePenalty')!;
    expect(frost.source).toBe(data.events.late_frost!.name);
    expect(frost.text).toMatch(/1 less rice/);
    expect(frost.until).toMatch(/Harvest/);
    expect(frost.tone).toBe('bad');
    expect(fx.some((e) => e.key === 'noSea')).toBe(true);
  });
});
