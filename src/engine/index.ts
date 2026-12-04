// Public API of the Tenka rules engine.
export * from './types';
export { defaultData, buildGameData, withRules, validateMap } from './data';
export type { GameData, Rules, ProvinceDef, SeaZoneDef, UnitDef, ClanDef, MapDef } from './data';
export { createGame } from './setup';
export { applyAction, validateAction, replay } from './actions';
export { defaultDisband } from './flow';
export * from './queries';
export { unitsAt, ownersAt, poolRemaining, clanUnitTotals, forceOf } from './forces';
export { checkDomination, finalVictory } from './victory';
export { defaultResponse } from './defaults';
export {
  estimateBattle,
  eligibleSupporters,
  sideUnits,
  supportUnits,
  retreatOptions,
  defaultCasualties,
  type BattleEstimate,
} from './battle';
export { dieResult, unitDice, daimyoDice, outcome, sideResult, tally } from './combat';
