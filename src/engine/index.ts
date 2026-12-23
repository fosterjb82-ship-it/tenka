// Public API of the Tenka rules engine.
export * from './types';
export { defaultData, buildGameData, withRules, validateMap } from './data';
export type { GameData, Rules, ProvinceDef, SeaZoneDef, UnitDef, ClanDef, MapDef, CardDef, EventDef, Effect } from './data';
export { createGame } from './setup';
export { applyAction, validateAction, replay, musterCost, musterLimit } from './actions';
export { agendaProgress, bestCard, cardDef, upgradeCost, type AgendaProgress } from './cards';
export { allianceBlock } from './alliances';
export { defaultDisband } from './flow';
export * from './queries';
export { unitsAt, ownersAt, poolRemaining, clanUnitTotals, forceOf } from './forces';
export { checkDomination, finalVictory } from './victory';
export { defaultResponse } from './defaults';
export {
  estimateBattle,
  estimateFrom,
  currentBattle,
  eligibleSupporters,
  sideUnits,
  supportUnits,
  battleLineup,
  retreatOptions,
  defaultCasualties,
  playableTactics,
  tacticEffects,
  type BattleEstimate,
} from './battle';
export { dieResult, unitDice, daimyoDice, outcome, sideResult, tally } from './combat';
