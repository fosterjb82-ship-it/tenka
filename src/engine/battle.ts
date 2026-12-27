// Battle state machine (spec section 6).
//
//   support → roll (+ daimyo rerolls) → resolve (casualties) → rout (+ retreat) → finish
//
// Each stage may queue decisions; flow.advance() calls runBattle again once
// they are answered. Tactic cards are chosen face down after support and
// revealed just before the roll.

import { daimyoDice, defaultRerolls, dieResult, outcome, unitDice, type SideMods } from './combat';
import type { Effect, GameData } from './data';
import { addUnits, countOf, ownersAt, removeUnits, totalCount, unitsAt } from './forces';
import { areAllied, clanState, provinceLeaders, upgradeEffects } from './queries';
import { rollD6, type RngHolder } from './rng';
import {
  ARMY,
  EngineError,
  NEUTRAL,
  UNIT_TYPES,
  type Battle,
  type BattleUnitRef,
  type ClanId,
  type Die,
  type GameState,
  type Owner,
  type Side,
  type BattleForce,
  type UnitCounts,
  type UnitType,
} from './types';
import { addFallen, addTurmoil, betray, log, routProof, setController } from './util';

const other = (side: Side): Side => (side === 'attacker' ? 'defender' : 'attacker');

function ownerName(data: GameData, owner: Owner): string {
  return owner === NEUTRAL ? 'The neutral garrison' : data.clans[owner].name;
}

function placeName(data: GameData, location: string): string {
  return data.provinceById[location]?.name ?? data.seaZoneById[location]?.name ?? location;
}

function describe(units: UnitCounts, data: GameData): string {
  return (
    UNIT_TYPES.filter((t) => (units[t] ?? 0) > 0)
      .map((t) => `${units[t]} ${data.units[t].name.toLowerCase()}`)
      .join(', ') || 'no units'
  );
}

export function currentBattle(state: GameState): Battle {
  if (!state.battle) throw new EngineError('No battle is being fought');
  return state.battle;
}

// ---- Starting a battle -----------------------------------------------------

export function startBattle(
  state: GameState,
  data: GameData,
  b: Pick<Battle, 'kind' | 'location' | 'attacker' | 'defender' | 'origin' | 'bySea' | 'army'>,
): void {
  state.battle = {
    id: state.nextBattleId++,
    ...b,
    supporters: [],
    stage: 'support',
    tactics: { attacker: null, defender: null },
    cancelled: [],
    silenced: [],
    routed: [],
    dice: { attacker: [], defender: [] },
    rerolled: { attacker: false, defender: false },
    outcome: null,
    losses: { attacker: {}, defender: {} },
  };
  state.step = 'battle';
  log(
    state,
    data,
    `Battle at ${placeName(data, b.location)}: ${data.clans[b.attacker].name} attacks with ${describe(b.army, data)}` +
      `${b.bySea ? ' from the sea' : ''} against ${ownerName(data, b.defender).replace(/^The/, 'the')}.`,
  );
}

/** Runs battle stages until a decision is needed (false) or the battle is over (true). */
export function runBattle(state: GameState, data: GameData): boolean {
  const b = currentBattle(state);
  for (;;) {
    if (state.pending.length > 0) return false;
    switch (b.stage) {
      case 'support':
        askSupport(state, data, b);
        b.stage = 'tactics';
        break;
      case 'tactics':
        askTactics(state, data, b);
        b.stage = 'roll';
        break;
      case 'roll':
        reveal(state, data, b);
        roll(state, data, b);
        b.stage = 'resolve';
        break;
      case 'resolve':
        resolve(state, data, b);
        b.stage = 'rout';
        break;
      case 'rout':
        rout(state, data, b);
        b.stage = 'finish';
        break;
      case 'finish':
        finish(state, data, b);
        return true;
    }
  }
}

// ---- Who is in the battle --------------------------------------------------

/** A clan's ready units that could support a battle: adjacent provinces (no daimyo), and ships next to a coastal battle. */
export function supportUnits(state: GameState, data: GameData, b: Battle, clan: ClanId): BattleUnitRef[] {
  const refs: BattleUnitRef[] = [];
  const add = (location: string, types: UnitType[]) => {
    const ready = (state.provinces[location] ?? state.seaZones[location])?.forces[clan]?.ready;
    for (const unit of types) {
      const count = countOf(ready, unit);
      if (count > 0) refs.push({ owner: clan, location, unit, routed: false, count });
    }
  };
  if (b.kind === 'land') {
    const def = data.provinceById[b.location];
    const landTypes = UNIT_TYPES.filter((t) => data.units[t].domain === 'land' && t !== 'daimyo');
    for (const n of def?.neighbors ?? []) add(n, landTypes);
    for (const z of def?.seaZones ?? []) add(z, ['ship']);
  } else if (data.rules.battle.navalSupport) {
    for (const z of data.seaZoneById[b.location]?.neighbors ?? []) add(z, ['ship']);
  }
  return refs;
}

/**
 * Clans that may declare support, and for which sides. The attacker and the
 * defender may support their own side with their ready units next to the
 * battle; a third clan may pick either side. Neutral garrisons get no support.
 */
export function eligibleSupporters(state: GameState, data: GameData, b: Battle): { clan: ClanId; sides: Side[] }[] {
  const sides: Side[] = b.defender === NEUTRAL ? ['attacker'] : ['attacker', 'defender'];
  return state.order
    .filter((c) => supportUnits(state, data, b, c).length > 0)
    .map((clan) => ({ clan, sides: clan === b.attacker ? ['attacker'] : clan === b.defender ? ['defender'] : sides }) as { clan: ClanId; sides: Side[] });
}

/** Is this clan supporting its own side (the attacker or the defender)? */
export function selfSupport(b: Battle, clan: ClanId): boolean {
  return clan === b.attacker || clan === b.defender;
}

/** Every unit on one side of the battle (casualty candidates). */
export function sideUnits(state: GameState, data: GameData, b: Battle, side: Side): BattleUnitRef[] {
  const refs: BattleUnitRef[] = [];
  if (side === 'attacker') {
    for (const unit of UNIT_TYPES) {
      const count = countOf(b.army, unit);
      if (count > 0) refs.push({ owner: b.attacker, location: ARMY, unit, routed: false, count });
    }
  } else {
    const f = (state.provinces[b.location] ?? state.seaZones[b.location])?.forces[b.defender];
    for (const routed of [false, true]) {
      for (const unit of UNIT_TYPES) {
        const count = countOf(routed ? f?.routed : f?.ready, unit);
        if (count > 0) refs.push({ owner: b.defender, location: b.location, unit, routed, count });
      }
    }
  }
  for (const s of b.supporters) if (s.side === side) refs.push(...supportUnits(state, data, b, s.clan));
  return refs;
}

/** Everyone in the battle, side by side: the army, the defenders, and each supporter. */
export function battleLineup(state: GameState, data: GameData, b: Battle): BattleForce[] {
  const out: BattleForce[] = [{ owner: b.attacker, side: 'attacker', units: { ...b.army }, routed: {}, support: false, silenced: false }];
  const f = (state.provinces[b.location] ?? state.seaZones[b.location])?.forces[b.defender];
  out.push({ owner: b.defender, side: 'defender', units: { ...(f?.ready ?? {}) }, routed: { ...(f?.routed ?? {}) }, support: false, silenced: false });
  for (const s of b.supporters) {
    const units: UnitCounts = {};
    for (const r of supportUnits(state, data, b, s.clan)) units[r.unit] = (units[r.unit] ?? 0) + r.count;
    out.push({ owner: s.clan, side: s.side, units, routed: {}, support: true, silenced: b.silenced.includes(s.clan) });
  }
  return out;
}

/** The clan that makes a side's choices (null for a neutral garrison). */
function mainClan(b: Battle, side: Side): ClanId | null {
  if (side === 'attacker') return b.attacker;
  return b.defender === NEUTRAL ? null : b.defender;
}

function hasReadyDaimyo(state: GameState, b: Battle, side: Side): boolean {
  if (side === 'attacker') return countOf(b.army, 'daimyo') > 0;
  if (b.defender === NEUTRAL) return false;
  return countOf(state.provinces[b.location]?.forces[b.defender]?.ready, 'daimyo') > 0;
}

// ---- Support ---------------------------------------------------------------

function askSupport(state: GameState, data: GameData, b: Battle): void {
  for (const { clan, sides } of eligibleSupporters(state, data, b)) {
    state.pending.push({ type: 'support', clan, battle: b.id, sides });
  }
}

export function resolveSupport(state: GameState, data: GameData, clan: ClanId, sides: Side[], side: Side | null): void {
  const b = currentBattle(state);
  if (side === null) {
    log(state, data, `${data.clans[clan].name} stays out of the battle.`);
    return;
  }
  if (!sides.includes(side)) throw new EngineError(`${data.clans[clan].name} can't support the ${side}`);
  const opposed = side === 'attacker' ? b.defender : b.attacker;
  if (!selfSupport(b, clan) && opposed !== NEUTRAL && areAllied(state, clan, opposed)) betray(state, data, clan, 'supported a battle against its ally');
  b.supporters.push({ clan, side });
  log(
    state,
    data,
    `${data.clans[clan].name} ${selfSupport(b, clan) ? 'supports its own side' : `supports the ${side}`} with ${supportUnits(state, data, b, clan)
      .map((r) => `${r.count} ${r.unit}`)
      .join(', ')}.`,
  );
}

// ---- Tactics ---------------------------------------------------------------

function sum(effects: Effect[], type: string): number {
  return effects.filter((e) => e.type === type).reduce((n, e) => n + (e.amount ?? 0), 0);
}

/** Effects of the tactic a side played (none if it played none or it was cancelled). */
export function tacticEffects(data: GameData, b: Battle, side: Side): Effect[] {
  const card = b.tactics[side];
  if (!card || b.cancelled.includes(side)) return [];
  return data.cards[card]?.effects ?? [];
}

function hasEffect(data: GameData, b: Battle, side: Side, type: string): boolean {
  return tacticEffects(data, b, side).some((e) => e.type === type);
}

/** Tactic cards in a clan's hand it may play on this side of this battle. */
export function playableTactics(state: GameState, data: GameData, b: Battle, side: Side, clan: ClanId): string[] {
  const hand = state.clans[clan]?.hand ?? [];
  return [...new Set(hand)].filter((id) => {
    const c = data.cards[id];
    if (!c || c.type !== 'tactic') return false;
    if (c.side && c.side !== 'either' && c.side !== side) return false;
    if (c.requires === 'castle') return b.kind === 'land' && !!data.provinceById[b.location]?.castle && side === 'defender';
    if (c.requires === 'seaMarch') return b.kind === 'land' && b.bySea && side === 'attacker';
    return true;
  });
}

function askTactics(state: GameState, data: GameData, b: Battle): void {
  for (const side of ['attacker', 'defender'] as Side[]) {
    const clan = mainClan(b, side);
    if (clan && playableTactics(state, data, b, side, clan).length > 0) {
      state.pending.push({ type: 'tactic', clan, battle: b.id, side });
    }
  }
}

export function resolveTactic(state: GameState, data: GameData, clan: ClanId, side: Side, card: string | null): void {
  const b = currentBattle(state);
  if (card === null) {
    log(state, data, `${data.clans[clan].name} plays no tactic.`);
    return;
  }
  if (!playableTactics(state, data, b, side, clan).includes(card)) {
    throw new EngineError(`${data.cards[card]?.name ?? card} can't be played here`);
  }
  const hand = clanState(state, clan).hand;
  hand.splice(hand.indexOf(card), 1);
  b.tactics[side] = card;
  log(state, data, `${data.clans[clan].name} plays a tactic card face down.`);
}

/** The enemy supporter with the most units in the battle (`others`: not the side's own clan). */
function strongestSupporter(state: GameState, data: GameData, b: Battle, side: Side, others = false): ClanId | null {
  let best: { clan: ClanId; n: number } | null = null;
  for (const s of b.supporters) {
    if (s.side !== side || b.silenced.includes(s.clan)) continue;
    if (others && selfSupport(b, s.clan)) continue;
    const n = supportUnits(state, data, b, s.clan).reduce((k, r) => k + r.count, 0);
    if (!best || n > best.n) best = { clan: s.clan, n };
  }
  return best?.clan ?? null;
}

/** Notes what a side's tactic did in this battle (shown with the card). */
function tnote(b: Battle, side: Side, text: string): void {
  (b.tacticLog ??= { attacker: [], defender: [] })[side].push(text);
}

const fallenCount = (b: Battle) => (b.fallen ?? []).reduce((n, f) => n + f.count, 0);

/** Turn the tactics face up and apply what happens before the roll. */
function reveal(state: GameState, data: GameData, b: Battle): void {
  const sides: Side[] = ['attacker', 'defender'];
  for (const side of sides) {
    const card = b.tactics[side];
    if (card) log(state, data, `${side === 'attacker' ? 'Attacker' : 'Defender'} reveals ${data.cards[card]?.name}: ${data.cards[card]?.text}`);
  }
  // Cancelling comes first: a cancelled card does nothing.
  for (const side of sides) {
    const foe = other(side);
    const foeCard = b.tactics[foe];
    for (const e of tacticEffects(data, b, side)) {
      if (e.type !== 'cancelTactic' || !foeCard || b.cancelled.includes(foe)) continue;
      if (e.card && !foeCard.startsWith(e.card)) continue;
      b.cancelled.push(foe);
      log(state, data, `${data.cards[foeCard]?.name} is cancelled.`);
      tnote(b, side, `Cancelled the enemy's ${data.cards[foeCard]?.name}`);
    }
  }
  for (const side of sides) {
    const foe = other(side);
    for (const e of tacticEffects(data, b, side)) {
      if (e.type === 'cancelSupport') {
        const gone = b.supporters.filter((s) => s.side === foe);
        b.supporters = b.supporters.filter((s) => s.side !== foe);
        for (const s of gone) log(state, data, `${data.clans[s.clan].name}'s support is cancelled.`);
        tnote(b, side, gone.length ? `Cancelled the support of ${gone.map((s) => data.clans[s.clan].name).join(', ')}` : 'The enemy had no supporters to cancel');
      } else if (e.type === 'flipSupporter') {
        const turn = strongestSupporter(state, data, b, foe, true);
        const entry = b.supporters.find((s) => s.clan === turn);
        if (turn && entry) {
          entry.side = side;
          log(state, data, `${data.clans[turn].name} switches sides!`);
          tnote(b, side, `${data.clans[turn].name} switched sides to fight for you`);
        } else tnote(b, side, 'The enemy had no supporter to turn');
      } else if (e.type === 'cancelSupporterDice') {
        const quiet = strongestSupporter(state, data, b, foe);
        if (quiet) {
          b.silenced.push(quiet);
          log(state, data, `${data.clans[quiet].name}'s supporting dice are cancelled.`);
          tnote(b, side, `Cancelled the dice of ${data.clans[quiet].name}, the enemy's supporter`);
        } else tnote(b, side, 'The enemy had no supporter whose dice could be cancelled');
      } else if (e.type === 'standUp' && side === 'defender' && b.defender !== NEUTRAL) {
        const f = (state.provinces[b.location] ?? state.seaZones[b.location])?.forces[b.defender];
        const routed = { ...(f?.routed ?? {}) };
        if (totalCount(routed) > 0) {
          for (const unit of UNIT_TYPES) {
            const n = countOf(routed, unit);
            if (n > 0) removeUnits(state, b.location, b.defender, unit, n, true);
          }
          addUnits(state, b.location, b.defender, routed);
          log(state, data, `${data.clans[b.defender].name} rallies ${describe(routed, data)}.`);
          tnote(b, side, `Rallied ${describe(routed, data)} back into the fight`);
        } else tnote(b, side, 'There were no routed units to rally');
      }
    }
  }
}

/** How a side's dice count: its tactic, plus upgrades in play. */
export function sideMods(state: GameState, data: GameData, b: Battle, side: Side): SideMods {
  const effects = tacticEffects(data, b, side);
  const owner = side === 'attacker' ? b.attacker : b.defender;
  const mods: SideMods = {
    owner,
    guards: sum(effects, 'addGuards'),
    casualtyFaces: effects.filter((e) => e.type === 'casualtyOn').flatMap((e) => e.faces ?? []),
    pierce: effects.some((e) => e.type === 'cavalryPierce') ? ['cavalry'] : [],
    ashigaruHitFaces: [],
  };
  if (side === 'defender' && owner !== NEUTRAL) {
    for (const e of upgradeEffects(state, owner, data, 'defendHitFaces')) mods.ashigaruHitFaces!.push(...(e.faces ?? []));
  }
  return mods;
}

// ---- Dice ------------------------------------------------------------------

interface RollGroup {
  owner: Owner;
  units: UnitCounts;
  attacking: boolean;
  daimyo: boolean;
  /** Extra dice from cards (rolled as samurai on land, ships at sea). */
  bonus?: number;
  bonusAs?: UnitType;
  /** Cavalry: extra dice each, or a fixed number each. */
  cavalryAdd?: number;
  cavalryTotal?: number;
}

function rollGroups(rng: RngHolder, data: GameData, groups: RollGroup[]): Die[] {
  const dice: Die[] = [];
  for (const g of groups) {
    for (const unit of UNIT_TYPES) {
      let each = unitDice(data, g.owner, unit, g.attacking);
      if (unit === 'cavalry') each = g.cavalryTotal ?? each + (g.cavalryAdd ?? 0);
      const n = countOf(g.units, unit) * each;
      for (let i = 0; i < n; i++) dice.push({ owner: g.owner, unit, face: rollD6(rng) });
    }
    for (let i = 0; i < (g.bonus ?? 0); i++) dice.push({ owner: g.owner, unit: g.bonusAs ?? 'samurai', face: rollD6(rng) });
    if (g.daimyo) {
      for (let i = 0; i < daimyoDice(data, g.owner); i++) dice.push({ owner: g.owner, unit: 'daimyo', face: rollD6(rng) });
    }
  }
  return dice;
}

function sideGroups(state: GameState, data: GameData, b: Battle, side: Side): RollGroup[] {
  const groups: RollGroup[] = [];
  const main: RollGroup =
    side === 'attacker'
      ? { owner: b.attacker, units: b.army, attacking: true, daimyo: hasReadyDaimyo(state, b, side) }
      : {
          owner: b.defender,
          units: (state.provinces[b.location] ?? state.seaZones[b.location])?.forces[b.defender]?.ready ?? {},
          attacking: false,
          daimyo: hasReadyDaimyo(state, b, side),
        };
  const effects = tacticEffects(data, b, side);
  main.bonus = sum(effects, 'addDice');
  main.bonusAs = b.kind === 'naval' ? 'ship' : 'samurai';
  main.cavalryAdd = sum(effects, 'cavalryDice');
  const total = effects.find((e) => e.type === 'cavalryDiceTotal');
  if (total) main.cavalryTotal = total.amount ?? 3;
  const clan = mainClan(b, side);
  if (clan && b.location === data.rules.game.kyoto) main.bonus += state.clans[clan]?.kyotoDice ?? 0;
  groups.push(main);
  for (const s of b.supporters) {
    if (s.side !== side || b.silenced.includes(s.clan)) continue;
    const units: UnitCounts = {};
    for (const r of supportUnits(state, data, b, s.clan)) units[r.unit] = (units[r.unit] ?? 0) + r.count;
    groups.push({ owner: s.clan, units, attacking: false, daimyo: false });
  }
  return groups;
}

function faces(dice: Die[]): string {
  return dice.length ? dice.map((d) => d.face).join(' ') : 'no dice';
}

function roll(state: GameState, data: GameData, b: Battle): void {
  b.lineup = battleLineup(state, data, b);
  for (const side of ['attacker', 'defender'] as Side[]) {
    b.dice[side] = rollGroups(state, data, sideGroups(state, data, b, side));
    log(state, data, `${side === 'attacker' ? 'Attacker' : 'Defender'} rolls ${b.dice[side].length} dice: ${faces(b.dice[side])}.`);
  }
  for (const side of ['attacker', 'defender'] as Side[]) {
    if (!hasEffect(data, b, side, 'rerollMisses')) continue;
    const mods = sideMods(state, data, b, side);
    const misses = b.dice[side].flatMap((d, i) =>
      d.owner === mods.owner && dieResult(data, d.unit, d.face, mods) === 'miss' ? [i] : [],
    );
    for (const i of misses) (b.dice[side][i] as Die).face = rollD6(state);
    tnote(b, side, misses.length ? `Rerolled ${misses.length} miss${misses.length === 1 ? '' : 'es'}` : 'There were no misses to reroll');
    if (misses.length) log(state, data, `${side === 'attacker' ? 'Attacker' : 'Defender'} rerolls ${misses.length} misses: now ${faces(b.dice[side])}.`);
  }
  for (const side of ['attacker', 'defender'] as Side[]) {
    const clan = mainClan(b, side);
    if (clan && hasReadyDaimyo(state, b, side)) state.pending.push({ type: 'reroll', clan, battle: b.id, side });
  }
}

export function resolveReroll(state: GameState, data: GameData, clan: ClanId, side: Side, indices: number[]): void {
  const b = currentBattle(state);
  if (b.rerolled[side]) throw new EngineError('This side has already rerolled');
  const dice = b.dice[side];
  const unique = new Set(indices);
  if (unique.size !== indices.length || indices.some((i) => !Number.isInteger(i) || i < 0 || i >= dice.length)) {
    throw new EngineError('Reroll indices must be distinct dice of your side');
  }
  b.rerolled[side] = true;
  if (indices.length === 0) {
    log(state, data, `${data.clans[clan].name} keeps the dice.`);
    return;
  }
  for (const i of indices) (dice[i] as Die).face = rollD6(state);
  log(state, data, `${data.clans[clan].name}'s daimyo rerolls ${indices.length} dice: now ${faces(dice)}.`);
}

// ---- Casualties ------------------------------------------------------------

function castleCancel(state: GameState, data: GameData, b: Battle): number {
  if (b.kind !== 'land' || !data.provinceById[b.location]?.castle) return 0;
  const prov = state.provinces[b.location];
  // The castle defends whoever holds it; defenders always control the province they stand in.
  if (!prov || prov.controller !== b.defender) return 0;
  let cancel = prov.fortify + sum(tacticEffects(data, b, 'defender'), 'castleCancel');
  if (b.defender !== NEUTRAL) cancel += sum(upgradeEffects(state, b.defender, data, 'castleCancel'), 'castleCancel');
  return cancel;
}

function resolve(state: GameState, data: GameData, b: Battle): void {
  const castle = castleCancel(state, data, b);
  b.outcome = outcome(data, b.dice, castle, { attacker: sideMods(state, data, b, 'attacker'), defender: sideMods(state, data, b, 'defender') });
  const o = b.outcome;
  log(
    state,
    data,
    `Score: attacker ${o.score.attacker}, defender ${o.score.defender}${castle ? ` (castle cancels ${castle})` : ''}. ` +
      `Casualties: ${o.kills.attacker} on the defender, ${o.kills.defender} on the attacker.`,
  );
  // Both sides take casualties at once, from the dice as rolled.
  for (const side of ['attacker', 'defender'] as Side[]) {
    const count = o.kills[other(side)];
    if (count === 0) continue;
    const refs = sideUnits(state, data, b, side);
    const clan = mainClan(b, side);
    const forced = forcedCasualties(refs, count);
    if (forced || !clan) {
      applyCasualties(state, data, b, side, forced ?? defaultCasualties(refs, count, data));
    } else {
      state.pending.push({ type: 'casualties', clan, battle: b.id, side, count });
    }
  }
}

/** The only possible pick, if there's just one (everything dies, or only one kind of unit can). */
function forcedCasualties(refs: BattleUnitRef[], count: number): BattleUnitRef[] | null {
  const nonDaimyo = refs.filter((r) => r.unit !== 'daimyo');
  const total = nonDaimyo.reduce((n, r) => n + r.count, 0);
  if (count >= total) {
    const extra = count - total;
    const daimyo = refs.filter((r) => r.unit === 'daimyo').map((r) => ({ ...r, count: Math.min(r.count, extra) }));
    return [...nonDaimyo, ...daimyo.filter((r) => r.count > 0)];
  }
  if (nonDaimyo.length === 1) return [{ ...(nonDaimyo[0] as BattleUnitRef), count }];
  return null;
}

/** Default pick: cheapest first, routed before ready, the daimyo last. */
export function defaultCasualties(refs: BattleUnitRef[], count: number, data: GameData): BattleUnitRef[] {
  const cost = (r: BattleUnitRef) =>
    r.unit === 'daimyo' ? Infinity : data.units[r.unit].cost.rice + data.units[r.unit].cost.money;
  const sorted = [...refs].sort((a, b) => cost(a) - cost(b) || Number(b.routed) - Number(a.routed));
  const picks: BattleUnitRef[] = [];
  let left = count;
  for (const r of sorted) {
    if (left === 0) break;
    const take = Math.min(left, r.count);
    picks.push({ ...r, count: take });
    left -= take;
  }
  return picks;
}

export function resolveCasualties(state: GameState, data: GameData, side: Side, count: number, picks: BattleUnitRef[]): void {
  applyCasualties(state, data, currentBattle(state), side, picks, count);
}

function sameRef(a: BattleUnitRef, b: BattleUnitRef): boolean {
  return a.owner === b.owner && a.location === b.location && a.unit === b.unit && a.routed === b.routed;
}

function applyCasualties(
  state: GameState,
  data: GameData,
  b: Battle,
  side: Side,
  picks: BattleUnitRef[],
  expected?: number,
): void {
  const refs = sideUnits(state, data, b, side);
  const available = refs.reduce((n, r) => n + r.count, 0);
  if (expected !== undefined) {
    const need = Math.min(expected, available);
    const got = picks.reduce((n, p) => n + p.count, 0);
    if (got !== need) throw new EngineError(`Choose exactly ${need} casualties (got ${got})`);
    const left = refs.map((r) => ({ ...r }));
    for (const p of picks) {
      if (!Number.isInteger(p.count) || p.count <= 0) throw new EngineError('Casualty counts must be positive integers');
      const r = left.find((x) => sameRef(x, p));
      if (!r || r.count < p.count) throw new EngineError(`No ${p.count} ${p.unit} of ${p.owner} at ${p.location} in this battle`);
      r.count -= p.count;
    }
    const daimyoPicked = picks.some((p) => p.unit === 'daimyo');
    const othersLeft = left.some((r) => r.unit !== 'daimyo' && r.count > 0);
    if (daimyoPicked && othersLeft) throw new EngineError('The daimyo can only fall when he is the last unit of his side');
  }
  for (const p of picks) destroy(state, data, b, p);
}

/** Destroy units in a battle: to the Fallen pile; a daimyo is killed. */
function destroy(state: GameState, data: GameData, b: Battle, r: BattleUnitRef): void {
  if (r.count <= 0) return;
  if (r.location === ARMY) {
    const left = countOf(b.army, r.unit) - r.count;
    if (left < 0) throw new EngineError(`The army has no ${r.count} ${r.unit}`);
    if (left === 0) delete b.army[r.unit];
    else b.army[r.unit] = left;
  } else {
    removeUnits(state, r.location, r.owner, r.unit, r.count, r.routed);
  }
  log(state, data, `${ownerName(data, r.owner)} loses ${r.count} ${data.units[r.unit].name.toLowerCase()}.`);
  const side: Side = r.owner === b.attacker || b.supporters.some((s) => s.clan === r.owner && s.side === 'attacker') ? 'attacker' : 'defender';
  b.losses[side][r.unit] = (b.losses[side][r.unit] ?? 0) + r.count;
  (b.fallen ??= []).push({ owner: r.owner, unit: r.unit, count: r.count });
  if (r.unit === 'daimyo' && r.owner !== NEUTRAL) killDaimyo(state, data, r.owner);
  else addFallen(state, data, r.owner, r.unit, r.count);
}

function killDaimyo(state: GameState, data: GameData, clan: ClanId): void {
  clanState(state, clan).daimyoAwaitingReturn = true;
  log(state, data, `${data.clans[clan].name}'s daimyo is killed! He returns next Spring.`, { kind: 'daimyoKilled', clan });
  addTurmoil(state, data, data.rules.turmoil.daimyoKilled, 'a daimyo was killed');
}

// ---- Rout and retreat ------------------------------------------------------

/** Where a defeated defender's units may retreat. */
export function retreatOptions(state: GameState, data: GameData, b: Battle, clan: ClanId): string[] {
  if (b.kind === 'land') {
    return (data.provinceById[b.location]?.neighbors ?? []).filter((n) => {
      const owners = ownersAt(state, n);
      if (owners.some((o) => o !== clan)) return false;
      return owners.length === 0 || state.provinces[n]?.controller === clan;
    });
  }
  return (data.seaZoneById[b.location]?.neighbors ?? []).filter((z) =>
    ownersAt(state, z).every((o) => o === clan || (o !== NEUTRAL && areAllied(state, clan, o))),
  );
}

function routInPlace(state: GameState, data: GameData, b: Battle, clan: ClanId): void {
  const byLocation = new Map<string, BattleUnitRef[]>();
  for (const r of supportUnits(state, data, b, clan)) byLocation.set(r.location, [...(byLocation.get(r.location) ?? []), r]);
  for (const [location, refs] of byLocation) {
    if (routProof(state, data, clan, refs.reduce((n, r) => n + r.count, 0))) continue;
    for (const r of refs) {
      removeUnits(state, r.location, clan, r.unit, r.count);
      addUnits(state, r.location, clan, { [r.unit]: r.count }, true);
      b.routed.push({ ...r, location, routed: true });
    }
  }
}

/** Winner-side effects that need the outcome: battles won, Humble the Mighty, Kawanakajima. */
function afterOutcome(state: GameState, data: GameData, b: Battle, winner: Side): void {
  const win = mainClan(b, winner);
  const lose = mainClan(b, other(winner));
  if (win) {
    const c = clanState(state, win);
    c.battlesWon++;
    if (lose && provinceLeaders(state).includes(lose)) c.beatLeader = true;
  }
  if (lose && hasEffect(data, b, winner, 'killDaimyo')) {
    const ref: BattleUnitRef | undefined = sideUnits(state, data, b, other(winner)).find((r) => r.owner === lose && r.unit === 'daimyo');
    if (ref) destroy(state, data, b, { ...ref, count: 1 });
    tnote(b, winner, ref ? 'Killed the enemy daimyo' : 'No enemy daimyo was in the battle');
  }
}

function rout(state: GameState, data: GameData, b: Battle): void {
  const o = b.outcome as NonNullable<Battle['outcome']>;
  const loser = other(o.winner);
  afterOutcome(state, data, b, o.winner);
  log(
    state,
    data,
    `${o.winner === 'attacker' ? data.clans[b.attacker].name : ownerName(data, b.defender)} wins the battle${
      o.score.attacker === o.score.defender ? ' (ties go to the defender)' : ''
    }.`,
    { kind: 'battle', place: b.location, attacker: b.attacker, defender: b.defender, winner: o.winner === 'attacker' ? b.attacker : b.defender },
  );
  for (const s of b.supporters) if (s.side === loser) routInPlace(state, data, b, s.clan);

  if (loser === 'attacker') {
    if (totalCount(b.army) > 0) {
      const standing = routProof(state, data, b.attacker, totalCount(b.army));
      addUnits(state, b.origin, b.attacker, b.army, !standing);
      if (!standing) {
        for (const unit of UNIT_TYPES) {
          const n = countOf(b.army, unit);
          if (n > 0) b.routed.push({ owner: b.attacker, location: b.origin, unit, routed: true, count: n });
        }
      }
      log(state, data, `${data.clans[b.attacker].name}'s army falls back${standing ? ' in good order' : ', routed,'} to ${placeName(data, b.origin)}.`);
    }
    b.army = {};
    return;
  }

  // The defender lost.
  if (hasEffect(data, b, 'attacker', 'preventRetreat')) {
    log(state, data, `${ownerName(data, b.defender)} can't retreat: every unit is destroyed.`);
    const before = fallenCount(b);
    destroyAll(state, data, b, true);
    tnote(b, 'attacker', `The defenders couldn't retreat: ${fallenCount(b) - before} more units destroyed`);
    return;
  }
  // Routed units are destroyed (not with Ordered Retreat); the rest are routed and retreat.
  const f = (state.provinces[b.location] ?? state.seaZones[b.location])?.forces[b.defender];
  if (hasEffect(data, b, 'defender', 'noRout')) tnote(b, 'defender', 'Lost, but the army retreated in good order instead of being routed');
  if (!hasEffect(data, b, 'defender', 'noRout')) {
    for (const unit of UNIT_TYPES) {
      const n = countOf(f?.routed, unit);
      if (n > 0) destroy(state, data, b, { owner: b.defender, location: b.location, unit, routed: true, count: n });
    }
  }
  if (unitsAt(state, b.location, b.defender) === 0) return;
  if (b.defender === NEUTRAL) {
    if (data.rules.battle.neutralLosersDestroyed) destroyAll(state, data, b, true);
    return;
  }
  const options = retreatOptions(state, data, b, b.defender);
  if (options.length === 0) {
    log(state, data, `${data.clans[b.defender].name} has nowhere to retreat.`);
    destroyAll(state, data, b, true); // routed units too (they survive this far only with Ordered Retreat)
  } else if (options.length === 1) {
    retreat(state, data, b, b.defender, options[0] as string);
  } else {
    state.pending.push({ type: 'retreat', clan: b.defender, battle: b.id, options });
  }
}

/** Destroy the defender's units in the battle (ready, and routed too if asked). */
function destroyAll(state: GameState, data: GameData, b: Battle, routedToo = false): void {
  const f = (state.provinces[b.location] ?? state.seaZones[b.location])?.forces[b.defender];
  const ready = { ...(f?.ready ?? {}) };
  const routed = { ...(f?.routed ?? {}) };
  // Daimyo last, so his death is logged after his army's.
  const order = [...UNIT_TYPES.filter((t) => t !== 'daimyo'), 'daimyo' as const];
  for (const unit of order) {
    const n = countOf(ready, unit);
    if (n > 0) destroy(state, data, b, { owner: b.defender, location: b.location, unit, routed: false, count: n });
    const m = routedToo ? countOf(routed, unit) : 0;
    if (m > 0) destroy(state, data, b, { owner: b.defender, location: b.location, unit, routed: true, count: m });
  }
}

export function resolveRetreat(state: GameState, data: GameData, clan: ClanId, options: string[], to: string): void {
  if (!options.includes(to)) throw new EngineError(`Can't retreat to ${to}`);
  retreat(state, data, currentBattle(state), clan, to);
}

function retreat(state: GameState, data: GameData, b: Battle, clan: ClanId, to: string): void {
  const f = (state.provinces[b.location] ?? state.seaZones[b.location])?.forces[clan];
  const ready = { ...(f?.ready ?? {}) };
  const routed = { ...(f?.routed ?? {}) };
  // Ordered Retreat: the units leave standing. Three Arrows: big stacks stay standing.
  const standing = hasEffect(data, b, 'defender', 'noRout') || routProof(state, data, clan, totalCount(ready));
  for (const unit of UNIT_TYPES) {
    const n = countOf(ready, unit);
    if (n > 0) removeUnits(state, b.location, clan, unit, n);
    const m = countOf(routed, unit);
    if (m > 0) removeUnits(state, b.location, clan, unit, m, true);
  }
  addUnits(state, to, clan, ready, !standing);
  if (totalCount(routed) > 0) addUnits(state, to, clan, routed, true);
  if (!standing) {
    for (const unit of UNIT_TYPES) {
      const n = countOf(ready, unit);
      if (n > 0) b.routed.push({ owner: clan, location: to, unit, routed: true, count: n });
    }
  }
  log(state, data, `${data.clans[clan].name} retreats${standing ? ' in good order' : ', routed,'} to ${placeName(data, to)}.`);
  if (b.kind === 'land' && data.rules.battle.retreatTakesControl && ownersAt(state, to).length === 1) {
    setController(state, data, to, clan);
  }
}

function finish(state: GameState, data: GameData, b: Battle): void {
  const o = b.outcome as NonNullable<Battle['outcome']>;
  if (o.winner === 'attacker' && totalCount(b.army) > 0) {
    addUnits(state, b.location, b.attacker, b.army);
    if (b.kind === 'land') setController(state, data, b.location, b.attacker);
  }
  pursue(state, data, b, o.winner);
  if (b.location === data.rules.game.kyoto) {
    for (const side of ['attacker', 'defender'] as Side[]) {
      const clan = mainClan(b, side);
      if (clan) clanState(state, clan).kyotoDice = 0;
    }
  }
  state.lastBattle = structuredClone(b);
  state.battle = null;
}

/** Ruthless Pursuit: the winner destroys routed enemy units from this battle, most valuable first (never a daimyo). */
function pursue(state: GameState, data: GameData, b: Battle, winner: Side): void {
  let left = sum(tacticEffects(data, b, winner), 'destroyRouted');
  if (left === 0) return;
  const before = fallenCount(b);
  pursueRouted(state, data, b, left);
  const n = fallenCount(b) - before;
  tnote(b, winner, n ? `Destroyed ${n} fleeing enemy unit${n === 1 ? '' : 's'}` : 'No routed enemy units were left to destroy');
}

function pursueRouted(state: GameState, data: GameData, b: Battle, amount: number): void {
  let left = amount;
  const value = (r: BattleUnitRef) => data.units[r.unit].cost.rice + data.units[r.unit].cost.money;
  const refs = b.routed.filter((r) => r.unit !== 'daimyo').sort((x, y) => value(y) - value(x));
  for (const r of refs) {
    if (left === 0) break;
    const here = (state.provinces[r.location] ?? state.seaZones[r.location])?.forces[r.owner]?.routed;
    const n = Math.min(left, r.count, countOf(here, r.unit));
    if (n === 0) continue;
    destroy(state, data, b, { ...r, count: n });
    left -= n;
  }
}

// ---- Odds ------------------------------------------------------------------

export interface BattleEstimate {
  /** Fraction of simulated battles the attacker wins. */
  attackerWins: number;
  /** Average casualties inflicted on each side. */
  attackerLosses: number;
  defenderLosses: number;
  samples: number;
}

/**
 * Estimated odds for an attack, from known information only: no supporters,
 * no hidden tactics; daimyo rerolls take the default (misses). Does not
 * change the game's RNG.
 */
export function estimateBattle(
  state: GameState,
  data: GameData,
  attack: { attacker: ClanId; location: string; army: UnitCounts },
  samples = data.rules.battle.oddsSamples,
): BattleEstimate {
  const kind = data.provinceById[attack.location] ? 'land' : 'naval';
  const forces = (state.provinces[attack.location] ?? state.seaZones[attack.location])?.forces ?? {};
  const defender = (Object.keys(forces) as Owner[]).find((o) => o !== attack.attacker) ?? NEUTRAL;
  const b: Battle = {
    id: 0,
    kind,
    location: attack.location,
    attacker: attack.attacker,
    defender,
    origin: attack.location,
    bySea: false,
    army: attack.army,
    supporters: [],
    stage: 'roll',
    tactics: { attacker: null, defender: null },
    cancelled: [],
    silenced: [],
    routed: [],
    dice: { attacker: [], defender: [] },
    rerolled: { attacker: false, defender: false },
    outcome: null,
    losses: { attacker: {}, defender: {} },
  };
  return estimateFrom(state, data, b, samples);
}

/**
 * Odds for a battle as described by `b` (a live battle, or a what-if with
 * supporters and tactics filled in). Tactic effects that act before the roll
 * (cancelling, flipping supporters, rally) are not simulated.
 */
export function estimateFrom(state: GameState, data: GameData, b: Battle, samples = data.rules.battle.oddsSamples): BattleEstimate {
  const groups = { attacker: sideGroups(state, data, b, 'attacker'), defender: sideGroups(state, data, b, 'defender') };
  const castle = castleCancel(state, data, b);
  const mods = { attacker: sideMods(state, data, b, 'attacker'), defender: sideMods(state, data, b, 'defender') };
  const rng: RngHolder = { rng: (state.rng ^ 0x5bd1e995) >>> 0 };
  let wins = 0;
  let aLoss = 0;
  let dLoss = 0;
  for (let i = 0; i < samples; i++) {
    const dice = { attacker: rollGroups(rng, data, groups.attacker), defender: rollGroups(rng, data, groups.defender) };
    for (const side of ['attacker', 'defender'] as Side[]) {
      if (groups[side][0]?.daimyo) for (const j of defaultRerolls(data, dice[side], mods[side])) (dice[side][j] as Die).face = rollD6(rng);
    }
    const o = outcome(data, dice, castle, mods);
    if (o.winner === 'attacker') wins++;
    aLoss += o.kills.defender;
    dLoss += o.kills.attacker;
  }
  return { attackerWins: wins / samples, attackerLosses: aLoss / samples, defenderLosses: dLoss / samples, samples };
}
