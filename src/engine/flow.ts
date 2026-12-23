// The season machine (spec section 4).
//
//   Game start and each new era: draft → seasonStart
//   Era end (after the season it ended in): eraEnd (keep one card) → eraStart → draft
//   Spring/Summer/Autumn: seasonStart → kyotoChoice → event → actions ×3 rounds → (Autumn: harvest) → seasonEnd
//   Winter:               seasonStart → event → upkeep → winterTurmoil → alliances → seasonEnd
//
// advance() runs automatic steps until the engine needs input: a pending
// decision, a clan's action, or the end of the game.

import { alliancesStep } from './alliances';
import { runBattle } from './battle';
import { draftStep, eraEndStep, eraStartStep, marketDrop } from './cards';
import type { GameData } from './data';
import { drawEvent, freshSeasonMods } from './events';
import { addUnits, removeUnits, standUpAll, unitsAt } from './forces';
import {
  activeClan,
  clanState,
  controlledCastles,
  currentSeason,
  harvestIncome,
  kyotoHolder,
  upkeepBill,
  upkeepShortfall,
} from './queries';
import { EngineError, type ClanId, type GameState, type Removal, type Step } from './types';
import { addTurmoil, log, seasonName } from './util';
import { checkDomination, finalVictory } from './victory';

type StepHandler = (state: GameState, data: GameData) => void;

const STEPS: Record<Exclude<Step, 'actions' | 'gameOver'>, StepHandler> = {
  seasonStart,
  kyotoChoice,
  event,
  harvest,
  upkeep,
  winterTurmoil,
  alliances,
  seasonEnd,
  eraEnd: eraEndStep,
  eraStart: eraStartStep,
  draft: draftStep,
  battle,
};

/** A battle in progress; when it ends, the attacker's turn ends. */
function battle(state: GameState, data: GameData): void {
  if (runBattle(state, data)) {
    state.step = 'actions';
    endTurn(state, data);
  }
}

export function advance(state: GameState, data: GameData): void {
  for (let guard = 0; guard < 10_000; guard++) {
    if (state.pending.length > 0 || state.step === 'actions' || state.step === 'gameOver') return;
    STEPS[state.step](state, data);
  }
  throw new EngineError('Game flow did not settle (loop guard)');
}

function isActionSeason(state: GameState, data: GameData): boolean {
  return data.rules.actionSeasons.includes(currentSeason(state, data));
}

function seasonStart(state: GameState, data: GameData): void {
  const season = currentSeason(state, data);
  log(state, data, `— ${seasonName(season)}, Year ${state.year} (Era ${state.era}) —`);

  standUpAll(state);
  for (const id of state.seats) clanState(state, id).soldRiceThisSeason = false;
  state.mods.season = freshSeasonMods();
  state.events.current = null;
  if (season === 'spring') {
    state.mods.season.noMarchInto = state.mods.nextSpring.noMarchInto;
    state.mods.nextSpring.noMarchInto = [];
  }
  if (season === 'spring') for (const id of state.seats) returnDaimyo(state, data, id);

  const n = state.seats.length;
  state.order = Array.from({ length: n }, (_, i) => state.seats[(state.firstSeat + i) % n] as ClanId);
  state.round = 0;
  state.turnIndex = 0;
  state.step = 'kyotoChoice';
}

/** A killed daimyo returns in Spring: at home, else at another castle the clan holds, else the clan is out of the race. */
function returnDaimyo(state: GameState, data: GameData, clan: ClanId): void {
  const c = clanState(state, clan);
  if (!c.daimyoAwaitingReturn) return;
  c.daimyoAwaitingReturn = false;
  const home = data.clans[clan].home;
  const castles = controlledCastles(state, clan, data);
  const at = castles.includes(home) ? home : castles[0];
  if (!at) {
    c.outOfKyotoRace = true;
    log(state, data, `${data.clans[clan].name} holds no castle: its daimyo can't return. Out of the race for Kyoto.`);
    return;
  }
  addUnits(state, at, clan, { daimyo: 1 });
  log(state, data, `${data.clans[clan].name}'s daimyo returns at ${data.provinceById[at]?.name}.`);
}

function kyotoChoice(state: GameState, data: GameData): void {
  state.step = 'event';
  if (!isActionSeason(state, data)) return;
  const holder = kyotoHolder(state, data);
  if (holder && state.order[0] !== holder) {
    state.pending.push({ type: 'kyotoFirst', clan: holder });
  }
}

/** Kyoto holder's answer: go first, the rest keep their rotated order. */
export function resolveKyotoFirst(state: GameState, data: GameData, clan: ClanId, goFirst: boolean): void {
  if (goFirst) {
    state.order = [clan, ...state.order.filter((c) => c !== clan)];
    log(state, data, `${data.clans[clan].name} holds Kyoto and chooses to go first.`);
  } else {
    log(state, data, `${data.clans[clan].name} holds Kyoto and keeps the normal turn order.`);
  }
}

function event(state: GameState, data: GameData): void {
  if (state.options.events) drawEvent(state, data);
  state.step = isActionSeason(state, data) ? 'actions' : 'upkeep';
  if (state.step === 'actions') {
    log(state, data, `Turn order: ${state.order.map((c) => data.clans[c].name).join(', ')}.`);
  }
}

/** Called after a clan takes its action for the month. */
export function endTurn(state: GameState, data: GameData): void {
  state.turnIndex++;
  if (state.turnIndex >= state.order.length) {
    state.turnIndex = 0;
    state.round++;
    if (state.round >= data.rules.actionsPerSeason) {
      state.step = currentSeason(state, data) === 'autumn' ? 'harvest' : 'seasonEnd';
    }
  }
}

function harvest(state: GameState, data: GameData): void {
  log(state, data, 'Harvest.');
  for (const id of state.order) {
    const c = clanState(state, id);
    const h = harvestIncome(state, id, data);
    c.rice += h.rice;
    c.money += h.money;
    const parts = [`provinces ${h.provinceRice} rice + ${h.provinceMoney} money`];
    for (const t of h.trade) parts.push(`trade ${t.zone} +${t.money} money`);
    for (const z of h.blockaded) parts.push(`${z} blockaded`);
    if (h.allianceRice || h.allianceMoney) parts.push(`alliance ${h.allianceRice} rice + ${h.allianceMoney} money`);
    if (h.upgradeMoney) parts.push(`upgrades +${h.upgradeMoney} money`);
    if (h.eventRice) parts.push(`event ${h.eventRice > 0 ? '+' : ''}${h.eventRice} rice`);
    if (h.multiplier !== 1) parts.push(`×${h.multiplier}`);
    log(state, data, `${data.clans[id].name} gains ${h.rice} rice and ${h.money} money (${parts.join('; ')}).`);
  }
  state.mods.harvest = { riceProvinceBonus: 0, ricePenalty: 0 };
  state.step = 'seasonEnd';
}

function upkeep(state: GameState, data: GameData): void {
  log(state, data, 'Upkeep.');
  for (const id of state.order) {
    const short = upkeepShortfall(state, id, data);
    if (short.landUnits > 0 || short.ships > 0) {
      state.pending.push({ type: 'disband', clan: id, landUnits: short.landUnits, ships: short.ships });
    } else {
      payUpkeep(state, data, id);
    }
  }
  state.step = 'winterTurmoil';
}

function payUpkeep(state: GameState, data: GameData, clan: ClanId): void {
  const c = clanState(state, clan);
  const bill = upkeepBill(state, clan, data);
  const rice = Math.min(c.rice, bill.rice);
  c.rice -= rice;
  c.money -= bill.money;
  const adj = [bill.riceDiscount ? `−${bill.riceDiscount} from cards and events` : '', bill.riceSurcharge ? `+${bill.riceSurcharge} for armies in the field` : '']
    .filter(Boolean)
    .join(', ');
  log(
    state,
    data,
    `${data.clans[clan].name} pays upkeep: ${rice} rice for ${bill.landUnits} land units${adj ? ` (${adj})` : ''}, ${bill.money} money for ${bill.ships} ships.`,
  );
}

/**
 * A clan that can't pay upkeep removes exactly the units it must: `landUnits`
 * land units and `ships` ships (its choice which), then pays. Removed units go
 * back to the pool and don't go to the Fallen pile.
 */
export function resolveDisband(
  state: GameState,
  data: GameData,
  clan: ClanId,
  owed: { landUnits: number; ships: number },
  removals: Removal[],
): void {
  let land = 0;
  let ships = 0;
  for (const r of removals) {
    if (!Number.isInteger(r.count) || r.count <= 0) throw new EngineError('Removal counts must be positive integers');
    const cls = data.units[r.unit].upkeepClass;
    if (cls === 'free') throw new EngineError(`${data.units[r.unit].name} can't be disbanded`);
    if (cls === 'land') land += r.count;
    else ships += r.count;
  }
  if (land !== owed.landUnits || ships !== owed.ships) {
    throw new EngineError(
      `Must remove exactly ${owed.landUnits} land units and ${owed.ships} ships (got ${land} and ${ships})`,
    );
  }
  for (const r of removals) removeUnits(state, r.location, clan, r.unit, r.count, r.routed ?? false);
  const desc = removals.map((r) => `${r.count} ${r.unit} (${r.location})`).join(', ');
  log(state, data, `${data.clans[clan].name} can't pay upkeep and disbands ${desc}.`);
  payUpkeep(state, data, clan);
}

/** Default disband choice (AI and timeouts): cheapest units first, routed before ready. */
export function defaultDisband(state: GameState, data: GameData, clan: ClanId): Removal[] {
  const decision = state.pending.find((d) => d.type === 'disband' && d.clan === clan);
  if (!decision || decision.type !== 'disband') throw new EngineError(`${clan} has no disband decision`);
  let land = decision.landUnits;
  let ships = decision.ships;
  const removals: Removal[] = [];
  const locations = [...Object.keys(state.provinces), ...Object.keys(state.seaZones)].sort();
  for (const routed of [true, false]) {
    for (const unit of data.disbandOrder) {
      const isShip = data.units[unit].upkeepClass === 'ship';
      for (const loc of locations) {
        const need = isShip ? ships : land;
        if (need === 0) break;
        const forces = state.provinces[loc]?.forces ?? state.seaZones[loc]?.forces;
        const bucket = routed ? forces?.[clan]?.routed : forces?.[clan]?.ready;
        const have = bucket?.[unit] ?? 0;
        const take = Math.min(have, need);
        if (take === 0) continue;
        removals.push({ location: loc, unit, count: take, routed });
        if (isShip) ships -= take;
        else land -= take;
      }
    }
  }
  return removals;
}

function winterTurmoil(state: GameState, data: GameData): void {
  addTurmoil(state, data, data.rules.turmoil.winter, 'Winter');
  state.step = 'alliances';
}

function alliances(state: GameState, _data: GameData): void {
  alliancesStep(state);
  state.step = 'seasonEnd';
}

function seasonEnd(state: GameState, data: GameData): void {
  const winter = currentSeason(state, data) === 'winter';

  // Season-end bookkeeping for agendas, and the market gets cheaper.
  const kyotoNeighbors = data.provinceById[data.rules.game.kyoto]?.neighbors ?? [];
  for (const id of state.seats) {
    const c = clanState(state, id);
    if (kyotoNeighbors.some((p) => unitsAt(state, p, id) > 0)) c.envoyReady = true;
    if (c.ally) c.allianceSeasons++;
  }
  marketDrop(state, data);

  const dom = checkDomination(state, data);
  if (dom) return endGame(state, data, dom);

  const newEra = state.eraEnding;
  if (newEra && state.era >= data.rules.game.eras) return endGame(state, data, finalVictory(state, data));
  if (winter && state.year >= data.rules.game.yearCap) return endGame(state, data, finalVictory(state, data));

  if (winter) {
    state.year++;
    state.seasonIndex = 0;
    state.mods.year = { tradeBonus: 0 };
  } else {
    state.seasonIndex++;
  }
  state.firstSeat = (state.firstSeat + 1) % state.seats.length;
  state.step = newEra ? 'eraEnd' : 'seasonStart';
}

function endGame(state: GameState, data: GameData, victory: NonNullable<GameState['winner']>): void {
  state.winner = victory;
  state.step = 'gameOver';
  log(state, data, `${data.clans[victory.clan].name} wins (${victory.type}): ${victory.reason}.`, { kind: 'victory', clan: victory.clan, type: victory.type });
}

/** For sanity checks: the clan the engine expects to act, or throws. */
export function expectActive(state: GameState, clan: ClanId): void {
  const active = activeClan(state);
  if (active !== clan) throw new EngineError(`It's not ${clan}'s turn (waiting on ${active ?? 'nobody'})`);
}
