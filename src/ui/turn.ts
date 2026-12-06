// What the player can do on their turn, for the guided action panel: which
// actions are possible right now (and why not), and where each can start.
// No React here, so it is unit-tested.

import {
  allianceBlock,
  clanState,
  musterLimit,
  UNIT_TYPES,
  validateAction,
  type ClanId,
  type GameData,
  type GameState,
  type UnitCounts,
  type UnitType,
} from '../engine';
import { marchTargets, navalTargets, seaMarchTargets } from './logic';

export type ActionKind = 'march' | 'seaMarch' | 'sail' | 'muster' | 'fortify' | 'trade' | 'develop' | 'alliance' | 'rest';

export interface ActionInfo {
  kind: ActionKind;
  label: string;
  /** One line on what it does. */
  help: string;
  /** Steps shown while doing it. */
  steps: string[];
  /** Where it can start: provinces or sea zones (map actions), market slots, card ids or clans. */
  options: string[];
  /** Why it can't be done now (null when it can). */
  blocked: string | null;
}

/** The player's ready land units in a province. */
export function landHere(s: GameState, clan: ClanId, province: string): UnitCounts {
  const ready = s.provinces[province]?.forces[clan]?.ready ?? {};
  const out: UnitCounts = {};
  for (const t of UNIT_TYPES) if (t !== 'ship' && (ready[t] ?? 0) > 0) out[t] = ready[t];
  return out;
}

export function shipsIn(s: GameState, clan: ClanId, zone: string): number {
  return s.seaZones[zone]?.forces[clan]?.ready.ship ?? 0;
}

const has = (u: UnitCounts) => UNIT_TYPES.some((t) => (u[t] ?? 0) > 0);

/** Every action, with where it can start and whether it's possible now. */
export function turnActions(s: GameState, data: GameData, clan: ClanId): ActionInfo[] {
  const c = clanState(s, clan);
  const provinces = Object.keys(s.provinces);
  const withUnits = provinces.filter((p) => has(landHere(s, clan, p)));
  const castles = provinces.filter((p) => s.provinces[p]?.controller === clan && data.provinceById[p]?.castle);

  const march = withUnits.filter((p) => marchTargets(s, data, clan, p, landHere(s, clan, p)).length > 0);
  const seaMarch = s.mods.season.noSea ? [] : withUnits.filter((p) => seaMarchTargets(s, data, clan, p, landHere(s, clan, p)).length > 0);
  const zones = Object.keys(s.seaZones).filter((z) => shipsIn(s, clan, z) > 0);
  const sail = zones.filter((z) => navalTargets(s, data, clan, z, shipsIn(s, clan, z)).length > 0);
  const muster = castles.filter((p) => musterLimit(s, data, clan, p, {}) > 0 && UNIT_TYPES.some((t: UnitType) =>
    validateAction(s, { type: 'muster', clan, province: p, units: { [t]: 1 } }, data) === null));
  const fortify = castles.filter((p) => validateAction(s, { type: 'fortify', clan, province: p }, data) === null);
  const trade = s.options.cards ? s.market.map((_, i) => String(i)).filter((i) => validateAction(s, { type: 'trade', clan, index: Number(i) }, data) === null) : [];
  const upgrades = c.hand.filter((id) => data.cards[id]?.type === 'upgrade');
  const develop = [...new Set(upgrades)].filter((id) => validateAction(s, { type: 'develop', clan, card: id }, data) === null);
  const allies = s.seats.filter((o) => o !== clan && !allianceBlock(s, data, clan, o));
  const alliance = allies.filter((o) => validateAction(s, { type: 'proposeAlliance', clan, target: o }, data) === null);

  const mapSteps = (what: string, to: string) => [`Choose where to start (${what})`, 'Choose how many units', `Choose ${to}`];
  return [
    {
      kind: 'march', label: 'Move', help: 'March land units to neighbouring provinces; an army may split up. Entering an enemy province starts a battle (one per move).',
      steps: [...mapSteps('a province with your units', 'the destination'), 'Send another group, or march'], options: march,
      blocked: march.length ? null : withUnits.length ? 'None of your armies has anywhere to go' : 'You have no ready land units',
    },
    {
      kind: 'seaMarch', label: 'Sea March', help: 'Carry land units by sea, along a chain of zones holding your ships, and land on any coast.',
      steps: mapSteps('a coastal province with your units', 'where to land'), options: seaMarch,
      blocked: seaMarch.length ? null : s.mods.season.noSea ? 'No sea travel this season (event)' : zones.length ? 'No army stands next to your ships' : 'You need ships at sea first (muster them at a port)',
    },
    {
      kind: 'sail', label: 'Sail', help: 'Move ships to a neighbouring sea zone. Entering a zone with enemy ships starts a naval battle.',
      steps: ['Choose a sea zone with your ships', 'Choose how many ships', 'Choose the destination zone'], options: sail,
      blocked: sail.length ? null : zones.length ? 'Your ships have nowhere to go' : 'You have no ships at sea',
    },
    {
      kind: 'muster', label: 'Muster', help: 'Recruit new units at one of your castles (ships at castles with a port).',
      steps: ['Choose one of your castles', 'Choose the units to recruit'], options: muster,
      blocked: muster.length ? null : castles.length ? 'Not enough rice or money, or no free pieces' : 'You hold no castle',
    },
    {
      kind: 'fortify', label: 'Fortify', help: `Raise a castle's fortify level by 1 (${data.rules.economy.fortifyCost} money). Each level cancels hits when it's attacked.`,
      steps: ['Choose one of your castles', 'Confirm'], options: fortify,
      blocked: fortify.length ? null : castles.length ? `Needs ${data.rules.economy.fortifyCost} money and a castle below the top level` : 'You hold no castle',
    },
    ...(s.options.cards ? [
      {
        kind: 'trade' as const, label: 'Trade', help: 'Buy one card from the market.',
        steps: ['Choose a card to buy'], options: trade,
        blocked: trade.length ? null : s.market.length ? 'You can’t afford any market card' : 'The market is empty',
      },
      {
        kind: 'develop' as const, label: 'Develop', help: 'Put an upgrade card from your hand into play for a lasting effect.',
        steps: ['Choose an upgrade from your hand'], options: develop,
        blocked: develop.length ? null : upgrades.length ? 'Not enough money for your upgrades' : 'No upgrade cards in your hand',
      },
    ] : []),
    {
      kind: 'alliance', label: 'Diplomacy', help: 'Propose an alliance. Allies can’t attack each other and each earn income from it; they may refuse.',
      steps: ['Choose a clan to propose to'], options: alliance,
      blocked: alliance.length ? null : c.ally ? `Already allied with ${data.clans[c.ally].name}` : 'No clan will consider an alliance now',
    },
    {
      kind: 'rest', label: 'Rest', help: `Do nothing else this month and gain ${data.rules.economy.restRice} rice.`,
      steps: ['Confirm'], options: ['rest'], blocked: null,
    },
  ];
}
