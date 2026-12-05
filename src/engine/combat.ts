// Pure dice maths for battles (spec section 6): what a face means, how many
// dice a unit rolls, and the result of two rolled sides. Shared by the battle
// state machine and the odds estimate, so both follow the same rules.

import type { GameData } from './data';
import type { Die, Owner, Side, UnitType } from './types';

export type DieResult = 'guard' | 'casualty' | 'hit' | 'miss';

/** Card effects that change how one side's dice count. All optional. */
export interface SideMods {
  /** Face changes apply only to this owner's dice (guards always count). */
  owner?: Owner;
  /** Faces that also count as casualties for every die of this side (Ambush, Nagashino Volley). */
  casualtyFaces?: number[];
  /** Extra hit faces for this side's ashigaru (Archers' Practice, defending). */
  ashigaruHitFaces?: number[];
  /** Units whose casualties the enemy's guards can't cancel (Cavalry Charge). */
  pierce?: UnitType[];
  /** Extra guards (Spear Wall, Ordered Retreat). */
  guards?: number;
}

/** 1 = guard; casualty faces (6, or 5–6 for arquebusiers) also count as hits; else hit faces; else miss. */
export function dieResult(data: GameData, unit: UnitType, face: number, mods?: SideMods): DieResult {
  if (face === 1) return 'guard';
  const profile = unit === 'daimyo' ? data.units[data.units.daimyo.bonusDiceAs ?? 'samurai'] : data.units[unit];
  if (profile.casualtyOn.includes(face) || mods?.casualtyFaces?.includes(face)) return 'casualty';
  if (profile.hitsOn.includes(face)) return 'hit';
  if (unit === 'ashigaru' && mods?.ashigaruHitFaces?.includes(face)) return 'hit';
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
  /** Casualties (included in `casualties`) that guards can't cancel. */
  pierce?: number;
}

export function tally(data: GameData, dice: Die[], mods?: SideMods): Tally {
  const t: Tally = { hits: 0, casualties: 0, guards: mods?.guards ?? 0, pierce: 0 };
  for (const d of dice) {
    const m = mods && (mods.owner === undefined || mods.owner === d.owner) ? mods : undefined;
    const r = dieResult(data, d.unit, d.face, m);
    if (r === 'guard') t.guards++;
    else if (r === 'casualty') {
      t.casualties++;
      if (m?.pierce?.includes(d.unit)) t.pierce = (t.pierce ?? 0) + 1;
    } else if (r === 'hit') t.hits++;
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
  const guarded = Math.min(enemyGuards, own.casualties - (own.pierce ?? 0));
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
  mods: Partial<Record<Side, SideMods>> = {},
): { score: Record<Side, number>; kills: Record<Side, number>; winner: Side } {
  const a = tally(data, dice.attacker, mods.attacker);
  const d = tally(data, dice.defender, mods.defender);
  const att = sideResult(data, a, d.guards, castle);
  const def = sideResult(data, d, a.guards, 0);
  return {
    score: { attacker: att.score, defender: def.score },
    kills: { attacker: att.kills, defender: def.kills },
    winner: att.score > def.score ? 'attacker' : 'defender', // ties go to the defender
  };
}

/** Default reroll: misses only (guards, hits and casualties are kept). */
export function defaultRerolls(data: GameData, dice: Die[], mods?: SideMods): number[] {
  return dice.flatMap((d, i) => {
    const m = mods && (mods.owner === undefined || mods.owner === d.owner) ? mods : undefined;
    return dieResult(data, d.unit, d.face, m) === 'miss' ? [i] : [];
  });
}
