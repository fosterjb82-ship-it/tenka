// What season cards have put into effect right now, read from the game's
// modifiers, named after the card that caused each one.

import type { GameData, GameState } from '../engine';

export interface ActiveEffect {
  key: string;
  icon: string;
  /** The season card behind it (when it can be found). */
  source: string | null;
  text: string;
  until: string;
  /** Bad for everyone (shown in red) or good (green). */
  tone: 'bad' | 'good' | 'neutral';
}

/** The most recent season card with an effect of this type. */
function sourceOf(game: GameState, data: GameData, type: string): string | null {
  for (let i = game.log.length - 1; i >= 0; i--) {
    const n = game.log[i]!.note;
    if (n?.kind !== 'event') continue;
    const ev = data.events[n.event];
    if (ev?.effects.some((e) => e.type === type)) return ev.name;
  }
  return null;
}

const placeList = (data: GameData, ids: string[]) => [...new Set(ids)].map((id) => data.provinceById[id]?.name ?? id).join(', ');

export function activeEffects(game: GameState, data: GameData): ActiveEffect[] {
  const m = game.mods;
  const out: ActiveEffect[] = [];
  const add = (type: string, e: Omit<ActiveEffect, 'key' | 'source'>) => out.push({ key: type, source: sourceOf(game, data, type), ...e });
  const season = 'until the end of this season';
  if (m.season.noMarchInto.length) add('noMarchInto', { icon: '🌊', text: `No marching into ${placeList(data, m.season.noMarchInto)}`, until: season, tone: 'bad' });
  if (m.season.noSea) add('noSea', { icon: '🌀', text: 'No sea moves, sailing or sea battles', until: season, tone: 'bad' });
  if (m.season.peasantLevy) add('peasantLevy', { icon: '🌾', text: `Muster: up to ${m.season.peasantLevy} ashigaru cost no rice`, until: season, tone: 'good' });
  if (m.season.roninForHire) add('roninForHire', { icon: '⚔', text: `Muster: up to ${m.season.roninForHire} samurai may be paid in money`, until: season, tone: 'good' });
  if (m.season.marketDiscount) add('marketDiscount', { icon: '🏮', text: `Market cards cost ${m.season.marketDiscount} less`, until: season, tone: 'good' });
  if (m.season.harshWinter) add('harshWinter', { icon: '❄', text: `Upkeep costs ${m.season.harshWinter} more rice`, until: season, tone: 'bad' });
  if (m.season.upkeepDiscount) add('upkeepDiscount', { icon: '🍶', text: `Upkeep costs ${m.season.upkeepDiscount} less rice`, until: season, tone: 'good' });
  if (m.season.famine) add('famine', { icon: '☠', text: 'Famine: a clan short of rice at upkeep loses one more unit', until: season, tone: 'bad' });
  if (m.harvest.riceProvinceBonus) add('harvestRicePerProvince', { icon: '🌾', text: `+${m.harvest.riceProvinceBonus} rice per rice province at the Harvest`, until: 'until the next Harvest (autumn)', tone: 'good' });
  if (m.harvest.ricePenalty) add('harvestRicePenalty', { icon: '🥶', text: `Each clan gets ${m.harvest.ricePenalty} less rice at the Harvest`, until: 'until the next Harvest (autumn)', tone: 'bad' });
  if (m.year.tradeBonus) add('tradeBonus', { icon: '⛵', text: `+${m.year.tradeBonus} money per trade route at the Harvest`, until: 'until the end of the year', tone: 'good' });
  if (m.nextSpring.noMarchInto.length) add('noMarchInto', { icon: '🌊', text: `Next spring: no marching into ${placeList(data, m.nextSpring.noMarchInto)}`, until: 'next spring', tone: 'bad' });
  return out;
}
