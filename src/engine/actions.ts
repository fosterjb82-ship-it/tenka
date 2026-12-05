// applyAction: the single entry point for changing a game. Pure: the input
// state is never modified; a new state is returned. Illegal actions throw
// EngineError (use validateAction to check first).

import { defaultData, type GameData } from './data';
import { addUnits, poolRemaining, totalCount } from './forces';
import { proposeAlliance, resolveAllianceExit, resolveAllianceOffer } from './alliances';
import { resolveCasualties, resolveReroll, resolveRetreat, resolveSupport, resolveTactic } from './battle';
import { develop, musterFree, playAgenda, resolveDraftPick, resolveKeepCard, trade } from './cards';
import { advance, endTurn, resolveDisband, resolveKyotoFirst } from './flow';
import { march, navalMove, seaMarch } from './movement';
import { activeClan, clanState, unitCost, upgradeEffects } from './queries';
import { EngineError, UNIT_TYPES, type Action, type ClanId, type GameState, type UnitCounts } from './types';
import { log } from './util';

export function applyAction(state: GameState, action: Action, data: GameData = defaultData): GameState {
  const s = structuredClone(state);
  apply(s, action, data);
  advance(s, data);
  return s;
}

/** Null if the action is legal now, otherwise the reason it isn't. */
export function validateAction(state: GameState, action: Action, data: GameData = defaultData): string | null {
  try {
    apply(structuredClone(state), action, data);
    return null;
  } catch (e) {
    if (e instanceof EngineError) return e.message;
    throw e;
  }
}

/** Replay a game from its config and action list. */
export function replay(initial: GameState, actions: Action[], data: GameData = defaultData): GameState {
  return actions.reduce((s, a) => applyAction(s, a, data), initial);
}

function apply(s: GameState, action: Action, data: GameData): void {
  if (s.step === 'gameOver') throw new EngineError('The game is over');
  const decision = s.pending[0];

  // Answers to pending decisions.
  if (DECISION_ACTIONS.has(action.type)) {
    if (!decision || decision.type !== action.type || decision.clan !== action.clan) {
      throw new EngineError(`No ${action.type} decision is waiting on ${action.clan}`);
    }
    if (action.type === 'kyotoFirst' && decision.type === 'kyotoFirst') {
      resolveKyotoFirst(s, data, action.clan, action.goFirst);
    } else if (action.type === 'disband' && decision.type === 'disband') {
      resolveDisband(s, data, action.clan, decision, action.removals);
    } else if (action.type === 'support' && decision.type === 'support') {
      resolveSupport(s, data, action.clan, decision.sides, action.side);
    } else if (action.type === 'reroll' && decision.type === 'reroll') {
      resolveReroll(s, data, action.clan, decision.side, action.dice);
    } else if (action.type === 'casualties' && decision.type === 'casualties') {
      resolveCasualties(s, data, decision.side, decision.count, action.picks);
    } else if (action.type === 'retreat' && decision.type === 'retreat') {
      resolveRetreat(s, data, action.clan, decision.options, action.to);
    } else if (action.type === 'draftPick' && decision.type === 'draftPick') {
      resolveDraftPick(s, data, action.clan, action.card);
    } else if (action.type === 'tactic' && decision.type === 'tactic') {
      resolveTactic(s, data, action.clan, decision.side, action.card);
    } else if (action.type === 'keepCard' && decision.type === 'keepCard') {
      resolveKeepCard(s, data, action.clan, action.card);
    } else if (action.type === 'allianceOffer' && decision.type === 'allianceOffer') {
      resolveAllianceOffer(s, data, action.clan, decision.from, action.accept);
    } else if (action.type === 'allianceExit' && decision.type === 'allianceExit') {
      resolveAllianceExit(s, data, action.clan, action.leave);
    }
    s.pending.shift();
    return;
  }

  if (decision) throw new EngineError(`Waiting on a ${decision.type} decision from ${decision.clan}`);
  if (s.step !== 'actions') throw new EngineError(`No actions allowed during ${s.step}`);
  if (activeClan(s) !== action.clan) {
    throw new EngineError(`It's ${activeClan(s)}'s turn, not ${action.clan}'s`);
  }
  if (action.why) log(s, data, `${name(data, action.clan)} (AI): ${action.why}`);

  switch (action.type) {
    case 'sellRice':
      sellRice(s, data, action.clan, action.money);
      return; // free action: the turn doesn't end
    case 'playAgenda':
      needCards(s);
      playAgenda(s, data, action.clan, action.card, action);
      return; // free action
    case 'trade':
      needCards(s);
      trade(s, data, action.clan, action.index);
      break;
    case 'develop':
      needCards(s);
      develop(s, data, action.clan, action.card);
      break;
    case 'proposeAlliance':
      proposeAlliance(s, data, action.clan, action.target);
      break;
    case 'rest':
      rest(s, data, action.clan);
      break;
    case 'muster':
      muster(s, data, action.clan, action.province, action.units, action.ronin ?? 0);
      break;
    case 'fortify':
      fortify(s, data, action.clan, action.province);
      break;
    case 'march':
      if (march(s, data, action)) return; // the turn ends when the battle does
      break;
    case 'seaMarch':
      if (seaMarch(s, data, action)) return;
      break;
    case 'navalMove':
      if (navalMove(s, data, action)) return;
      break;
    case 'kyotoFirst':
    case 'disband':
    case 'support':
    case 'reroll':
    case 'casualties':
    case 'retreat':
    case 'draftPick':
    case 'tactic':
    case 'keepCard':
    case 'allianceOffer':
    case 'allianceExit':
      throw new EngineError(`No ${action.type} decision is waiting`);
    default: {
      const never: never = action;
      throw new EngineError(`Unknown action ${(never as Action).type}`);
    }
  }
  endTurn(s, data);
}

const DECISION_ACTIONS = new Set<Action['type']>([
  'kyotoFirst',
  'disband',
  'support',
  'reroll',
  'casualties',
  'retreat',
  'draftPick',
  'tactic',
  'keepCard',
  'allianceOffer',
  'allianceExit',
]);

function needCards(s: GameState): void {
  if (!s.options.cards) throw new EngineError('This game is played without cards');
}

function name(data: GameData, clan: ClanId): string {
  return data.clans[clan].name;
}

function sellRice(s: GameState, data: GameData, clan: ClanId, money: number): void {
  const c = clanState(s, clan);
  const rate = data.rules.economy.sellRice;
  if (c.soldRiceThisSeason) throw new EngineError('Rice has already been sold this season');
  if (!Number.isInteger(money) || money <= 0) throw new EngineError('Money must be a positive integer');
  const rice = money * (rate.rice / rate.money);
  if (c.rice < rice) throw new EngineError(`Need ${rice} rice to sell for ${money} money (have ${c.rice})`);
  c.rice -= rice;
  c.money += money;
  c.soldRiceThisSeason = true;
  log(s, data, `${name(data, clan)} sells ${rice} rice for ${money} money.`);
}

function rest(s: GameState, data: GameData, clan: ClanId): void {
  const gain = data.rules.economy.restRice;
  clanState(s, clan).rice += gain;
  log(s, data, `${name(data, clan)} rests (+${gain} rice).`);
}

function ownCastle(s: GameState, data: GameData, clan: ClanId, province: string) {
  const def = data.provinceById[province];
  if (!def) throw new EngineError(`Unknown province ${province}`);
  if (!def.castle) throw new EngineError(`${def.name} has no castle`);
  const prov = s.provinces[province];
  if (prov?.controller !== clan) throw new EngineError(`${name(data, clan)} doesn't control ${def.name}`);
  return { def, prov };
}

/** What a Muster costs: unit costs after passives and upgrades, then this season's events. */
export function musterCost(
  s: GameState,
  data: GameData,
  clan: ClanId,
  units: UnitCounts,
  ronin = 0,
): { rice: number; money: number } {
  let rice = 0;
  let money = 0;
  for (const t of UNIT_TYPES) {
    const n = units[t] ?? 0;
    if (n <= 0) continue;
    const c = unitCost(s, clan, t, data);
    rice += c.rice * n;
    money += c.money * n;
  }
  const m = s.mods.season;
  // Peasant Levy: some ashigaru cost no rice.
  rice -= Math.min(units.ashigaru ?? 0, m.peasantLevy) * unitCost(s, clan, 'ashigaru', data).rice;
  // Ronin for Hire: some samurai paid in money instead of rice.
  const hired = Math.min(ronin, units.samurai ?? 0, m.roninForHire);
  const samuraiRice = unitCost(s, clan, 'samurai', data).rice;
  rice -= hired * samuraiRice;
  money += hired * samuraiRice;
  return { rice: Math.max(0, rice), money: Math.max(0, money) };
}

/** Most units one Muster at this castle may raise (Shipyard: one more if it's a ship). */
export function musterLimit(s: GameState, data: GameData, clan: ClanId, province: string, units: UnitCounts = {}): number {
  const base = (s.provinces[province]?.fortify ?? 0) + data.rules.economy.musterBase;
  const shipyard = upgradeEffects(s, clan, data, 'extraShipMuster').length > 0;
  return base + (shipyard && data.provinceById[province]?.port && (units.ship ?? 0) > 0 ? 1 : 0);
}

function muster(s: GameState, data: GameData, clan: ClanId, province: string, units: UnitCounts, ronin: number): void {
  const { def } = ownCastle(s, data, clan, province);
  const c = clanState(s, clan);

  const total = totalCount(units);
  const max = musterLimit(s, data, clan, province, units);
  if (total <= 0) throw new EngineError('Muster at least one unit');
  if (total > max) throw new EngineError(`${def.name} can muster up to ${max} units`);
  if (!Number.isInteger(ronin) || ronin < 0) throw new EngineError('Ronin count must be a non-negative integer');
  if (ronin > 0 && s.mods.season.roninForHire === 0) throw new EngineError('No ronin are for hire this season');

  const pool = poolRemaining(s, clan, data);
  for (const t of UNIT_TYPES) {
    const n = units[t] ?? 0;
    if (n === 0) continue;
    if (!Number.isInteger(n) || n < 0) throw new EngineError('Unit counts must be non-negative integers');
    const u = data.units[t];
    if (!u.musterable) throw new EngineError(`${u.name} can't be mustered`);
    if (u.locked && !c.unlocked.includes(t)) throw new EngineError(`${u.name} isn't unlocked`);
    if (u.domain === 'sea' && !def.port) throw new EngineError(`${def.name} has no port for ships`);
    if (n > pool[t]) throw new EngineError(`Only ${pool[t]} ${u.name} left in the pool`);
  }
  const { rice, money } = musterCost(s, data, clan, units, ronin);
  if (c.rice < rice || c.money < money) {
    throw new EngineError(`Costs ${rice} rice and ${money} money (have ${c.rice} and ${c.money})`);
  }
  c.rice -= rice;
  c.money -= money;

  const land: UnitCounts = {};
  const sea: UnitCounts = {};
  for (const t of UNIT_TYPES) {
    const n = units[t] ?? 0;
    if (n > 0) (data.units[t].domain === 'sea' ? sea : land)[t] = n;
  }
  if (totalCount(land) > 0) addUnits(s, province, clan, land);
  if (totalCount(sea) > 0 && def.port) addUnits(s, def.port, clan, sea);

  const desc = UNIT_TYPES.filter((t) => (units[t] ?? 0) > 0)
    .map((t) => `${units[t]} ${data.units[t].name.toLowerCase()}`)
    .join(', ');
  log(s, data, `${name(data, clan)} musters ${desc} at ${def.name} for ${rice} rice and ${money} money.`);

  // Echigo Levy: a free ashigaru with each Muster at home.
  if (province === data.clans[clan].home) {
    for (const e of upgradeEffects(s, clan, data, 'homeLevy')) musterFree(s, data, clan, province, e.unit, e.count ?? 1);
  }
}

function fortify(s: GameState, data: GameData, clan: ClanId, province: string): void {
  const { def, prov } = ownCastle(s, data, clan, province);
  const c = clanState(s, clan);
  const { fortifyCost, fortifyMax } = data.rules.economy;
  if (prov.fortify >= fortifyMax) throw new EngineError(`${def.name} is already at fortify level ${fortifyMax}`);
  if (c.money < fortifyCost) throw new EngineError(`Fortify costs ${fortifyCost} money (have ${c.money})`);
  c.money -= fortifyCost;
  prov.fortify++;
  log(s, data, `${name(data, clan)} fortifies ${def.name} to level ${prov.fortify}.`);
}

