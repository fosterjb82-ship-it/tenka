// Pure dice maths for battles (spec section 6): what a face means, how many
// dice a unit rolls, and the result of two rolled sides. Shared by the battle
// state machine and the odds estimate, so both follow the same rules.

import type { GameData } from './data';
import type { Die, Owner, Side, UnitType } from './types';

export type DieResult = 'guard' | 'casualty' | 'hit' | 'miss';

/** 1 = guard; casualty faces (6, or 5–6 for arquebusiers) also count as hits; else hit faces; else miss. */
export function dieResult(data: GameData, unit: UnitType, face: number): DieResult {
  if (face === 1) return 'guard';
  const profile = unit === 'daimyo' ? data.units[data.units.daimyo.bonusDiceAs ?? 'samurai'] : data.units[unit];
  if (profile.casualtyOn.includes(face)) return 'casualty';
  if (profile.hitsOn.includes(face)) return 'hit';
  return 'miss';
}

/** Dice one unit rolls. Cavalry roll 2 when attacking; Mōri ships roll 2. Daimyo dice are separate. */
export function unitDice(data: GameData, owner: Owner, unit: UnitType, attacking: boolean): number {
  if (unit === 'daimyo') return 0;
  if (unit === 'ship' && owner !== 'neutral' && data.clans[owner].passive === 'navalPower') return 2;
  return attacking ? data.units[unit].attackDice : data.units[unit].dice;
}

/** A ready daimyo's bonus dice (Uesugi: one more). */
export function daimyoDice(data: GameData, owner: Owner): number {
  const base = data.units.daimyo.bonusDice ?? 2;
  return owner !== 'neutral' && data.clans[owner].passive === 'daimyoExtraDie' ? base + 1 : base;
}

export interface Tally {
  hits: number;
  casualties: number;
  guards: number;
}

export function tally(data: GameData, dice: Die[]): Tally {
  const t: Tally = { hits: 0, casualties: 0, guards: 0 };
  for (const d of dice) {
    const r = dieResult(data, d.unit, d.face);
    if (r === 'guard') t.guards++;
    else if (r === 'casualty') t.casualties++;
    else if (r === 'hit') t.hits++;
  }
  return t;
}

export interface SideResult {
  /** Plain hits + casualties after cancelling: decides who wins. */
  score: number;
  /** Uncancelled casualties: units destroyed on the other side. */
  kills: number;
}

/**
 * One side's result against the other's guards (and, for the attacker, the
 * defender's castle). Guards cancel casualties one for one; by default a
 * cancelled casualty still scores as a plain hit. The castle cancels plain
 * hits first, then casualties.
 */
export function sideResult(data: GameData, own: Tally, enemyGuards: number, castle: number): SideResult {
  const rules = data.rules.battle;
  const guarded = Math.min(enemyGuards, own.casualties);
  let casualties = own.casualties - guarded;
  let hits = own.hits + (rules.guardCancelsScore ? 0 : guarded);
  let cancel = castle;
  const fromHits = Math.min(cancel, hits);
  hits -= fromHits;
  cancel -= fromHits;
  if (rules.castleCancelsCasualties) casualties -= Math.min(cancel, casualties);
  return { score: hits + casualties, kills: casualties };
}

export function outcome(
  data: GameData,
  dice: Record<Side, Die[]>,
  castle: number,
): { score: Record<Side, number>; kills: Record<Side, number>; winner: Side } {
  const a = tally(data, dice.attacker);
  const d = tally(data, dice.defender);
  const att = sideResult(data, a, d.guards, castle);
  const def = sideResult(data, d, a.guards, 0);
  return {
    score: { attacker: att.score, defender: def.score },
    kills: { attacker: att.kills, defender: def.kills },
    winner: att.score > def.score ? 'attacker' : 'defender', // ties go to the defender
  };
}

/** Default reroll: misses only (guards, hits and casualties are kept). */
export function defaultRerolls(data: GameData, dice: Die[]): number[] {
  return dice.flatMap((d, i) => (dieResult(data, d.unit, d.face) === 'miss' ? [i] : []));
}
