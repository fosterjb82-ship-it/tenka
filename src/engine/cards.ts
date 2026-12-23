// Cards (spec section 8): the era draft, the market, the era change, and the
// Trade, Develop and Play Agenda actions. Tactics are played in battle.ts.

import type { CardDef, Effect, GameData } from './data';
import { addUnits, ownersAt, poolRemaining, unitsAt } from './forces';
import { clanState, controlledCastles, controlledProvinces, marketPrice } from './queries';
import { shuffle } from './rng';
import { EngineError, NEUTRAL, type ClanId, type GameState, type MarketSlot } from './types';
import { addTurmoil, log, routAll } from './util';

export function cardDef(data: GameData, id: string): CardDef {
  const c = data.cards[id];
  if (!c) throw new EngineError(`Unknown card ${id}`);
  return c;
}

function takeFromHand(state: GameState, data: GameData, clan: ClanId, card: string): void {
  const hand = clanState(state, clan).hand;
  const i = hand.indexOf(card);
  if (i < 0) throw new EngineError(`${data.clans[clan].name} has no ${data.cards[card]?.name ?? card} in hand`);
  hand.splice(i, 1);
}

// ---- Draft -----------------------------------------------------------------

/** The draft step: deal, collect picks, pass, and finish into the market. */
export function draftStep(state: GameState, data: GameData): void {
  if (!state.options.cards) {
    state.step = 'seasonStart';
    return;
  }
  const rules = data.rules.draft;
  if (!state.draft) {
    const deck = shuffle(state, [...(data.eraDecks[state.era] ?? [])]);
    const packets: Partial<Record<ClanId, string[]>> = {};
    for (const clan of state.seats) packets[clan] = deck.splice(0, rules.dealt);
    state.draft = { picks: 0, packets, chosen: {} };
    log(state, data, `Era ${state.era} draft: each clan is dealt ${rules.dealt} cards and keeps ${rules.kept}.`);
  }
  const d = state.draft;
  if (state.seats.every((c) => d.chosen[c] !== undefined)) {
    // Everyone has chosen: keep the picks, pass the rest.
    for (const clan of state.seats) {
      const card = d.chosen[clan] as string;
      const packet = d.packets[clan] as string[];
      packet.splice(packet.indexOf(card), 1);
      clanState(state, clan).hand.push(card);
    }
    d.chosen = {};
    d.picks++;
    const dir = rules.passDirection[String(state.era)] ?? 'left';
    const n = state.seats.length;
    const passed: Partial<Record<ClanId, string[]>> = {};
    state.seats.forEach((clan, i) => {
      // Left = to the next seat clockwise.
      const to = state.seats[(i + (dir === 'left' ? 1 : n - 1)) % n] as ClanId;
      passed[to] = d.packets[clan];
    });
    d.packets = passed;
  }
  if (d.picks < rules.kept && state.seats.some((c) => (d.packets[c]?.length ?? 0) > 0)) {
    for (const clan of state.seats) state.pending.push({ type: 'draftPick', clan, pick: d.picks });
    return;
  }
  finishDraft(state, data);
}

export function resolveDraftPick(state: GameState, data: GameData, clan: ClanId, card: string): void {
  const d = state.draft;
  if (!d) throw new EngineError('No draft is running');
  if (!d.packets[clan]?.includes(card)) throw new EngineError(`${data.cards[card]?.name ?? card} isn't in your packet`);
  d.chosen[clan] = card;
}

function finishDraft(state: GameState, data: GameData): void {
  const d = state.draft;
  const m = data.rules.market;
  const leftovers = state.seats.flatMap((c) => d?.packets[c] ?? []);
  const toMarket = leftovers.slice(0, Math.max(0, m.slots - state.market.length));
  for (const card of toMarket) state.market.push({ card, price: m.entryPrice });
  state.draft = null;
  for (const clan of state.seats) {
    const card = data.clans[clan].clanCards[state.era - 1];
    if (card && data.cards[card]) clanState(state, clan).hand.push(card);
  }
  log(
    state,
    data,
    `Draft over. ${toMarket.length} cards go to the market${leftovers.length > toMarket.length ? `, ${leftovers.length - toMarket.length} are discarded` : ''}; each clan adds its Era ${state.era} clan card.`,
  );
  state.step = 'seasonStart';
}

// ---- Era change ------------------------------------------------------------

/** Era end: each clan keeps one card (its choice), the rest are discarded. */
export function eraEndStep(state: GameState, data: GameData): void {
  log(state, data, `Era ${state.era} ends.`, {
    kind: 'eraEnd',
    era: state.era,
    standings: state.seats.map((clan) => ({ clan, provinces: controlledProvinces(state, clan).length, castles: controlledCastles(state, clan, data).length })),
    kyoto: state.provinces[data.rules.game.kyoto]?.controller ?? null,
  });
  state.events.current = null;
  for (const clan of state.seats) {
    const hand = clanState(state, clan).hand;
    if (hand.length > data.rules.draft.carryOver) state.pending.push({ type: 'keepCard', clan });
  }
  state.step = 'eraStart';
}

export function resolveKeepCard(state: GameState, data: GameData, clan: ClanId, card: string | null): void {
  const c = clanState(state, clan);
  if (card !== null && !c.hand.includes(card)) throw new EngineError(`${data.cards[card]?.name ?? card} isn't in your hand`);
  const dropped = c.hand.length - (card ? 1 : 0);
  c.hand = card ? [card] : [];
  log(state, data, `${data.clans[clan].name} keeps ${card ? 'one card' : 'no cards'} and discards ${dropped}.`);
}

export function eraStartStep(state: GameState, data: GameData): void {
  state.era++;
  state.turmoil = 0;
  state.eraEnding = false;
  state.market = [];
  for (const clan of state.seats) {
    const c = clanState(state, clan);
    c.battlesWon = 0;
    c.beatLeader = false;
    c.envoyReady = false;
  }
  log(state, data, `Era ${state.era} begins. Turmoil resets to 0 and the market is cleared.`, { kind: 'era', era: state.era });
  state.step = state.options.cards ? 'draft' : 'seasonStart';
}

// ---- Market ----------------------------------------------------------------

/** Unbought market cards get cheaper each season. */
export function marketDrop(state: GameState, data: GameData): void {
  const m = data.rules.market;
  for (const slot of state.market) slot.price = Math.max(m.minPrice, slot.price - m.dropPerSeason);
}

/** Put a card into the market; when it's full, the cheapest card makes room. */
export function addToMarket(state: GameState, data: GameData, card: string): void {
  const m = data.rules.market;
  if (state.market.length >= m.slots) {
    const cheapest = state.market.reduce((lo, s, i, all) => (s.price < (all[lo] as MarketSlot).price ? i : lo), 0);
    state.market.splice(cheapest, 1);
  }
  state.market.push({ card, price: m.entryPrice });
}

function takeMarketCard(state: GameState, data: GameData, clan: ClanId, index: number, price: number): void {
  const slot = state.market[index];
  if (!slot) throw new EngineError(`No market card ${index}`);
  const c = clanState(state, clan);
  if (c.money < price) throw new EngineError(`${cardDef(data, slot.card).name} costs ${price} money (have ${c.money})`);
  c.money -= price;
  state.market.splice(index, 1);
  c.hand.push(slot.card);
  log(state, data, `${data.clans[clan].name} takes ${cardDef(data, slot.card).name} from the market${price ? ` for ${price} money` : ' free'}.`);
}

/** Trade action: buy one market card. */
export function trade(state: GameState, data: GameData, clan: ClanId, index: number): void {
  takeMarketCard(state, data, clan, index, marketPrice(state, clan, index, data));
}

// ---- Develop ---------------------------------------------------------------

export function upgradeCost(data: GameData, card: string): number {
  return cardDef(data, card).cost?.money ?? 0;
}

/** Develop action: play an upgrade from hand, paying its cost. */
export function develop(state: GameState, data: GameData, clan: ClanId, card: string): void {
  const def = cardDef(data, card);
  if (def.type !== 'upgrade') throw new EngineError(`${def.name} isn't an upgrade`);
  const c = clanState(state, clan);
  if (!c.hand.includes(card)) throw new EngineError(`${def.name} isn't in your hand`);
  const cost = upgradeCost(data, card);
  if (c.money < cost) throw new EngineError(`${def.name} costs ${cost} money (have ${c.money})`);
  takeFromHand(state, data, clan, card);
  c.money -= cost;
  c.upgrades.push(card);
  for (const e of def.effects ?? []) {
    if (e.type === 'unlockUnit' && e.unit && !c.unlocked.includes(e.unit)) c.unlocked.push(e.unit);
  }
  log(state, data, `${data.clans[clan].name} develops ${def.name} for ${cost} money: ${def.text}`, { kind: 'develop', clan, card });
}

// ---- Agendas ---------------------------------------------------------------

export interface AgendaProgress {
  have: number;
  need: number;
  met: boolean;
}

function kyotoRing(data: GameData, depth: number): Set<string> {
  const kyoto = data.rules.game.kyoto;
  let frontier = [kyoto];
  const seen = new Set([kyoto]);
  for (let d = 0; d < depth; d++) {
    frontier = frontier.flatMap((p) => data.provinceById[p]?.neighbors ?? []).filter((n) => !seen.has(n));
    for (const n of frontier) seen.add(n);
  }
  seen.delete(kyoto);
  return seen;
}

/** How close a clan is to an agenda's condition. */
export function agendaProgress(state: GameState, data: GameData, clan: ClanId, card: string): AgendaProgress {
  const cond = cardDef(data, card).condition;
  if (!cond) return { have: 0, need: 1, met: false };
  const c = clanState(state, clan);
  const owned = controlledProvinces(state, clan);
  const def = (id: string) => data.provinceById[id];
  const count = (n: number, need: number) => ({ have: n, need, met: n >= need });
  switch (cond.type) {
    case 'coastalProvinces':
      return count(owned.filter((p) => def(p)?.coast).length, cond.count ?? 0);
    case 'riceProvinces':
      return count(owned.filter((p) => (def(p)?.rice ?? 0) > 0).length, cond.count ?? 0);
    case 'moneyProvinces':
      return count(owned.filter((p) => (def(p)?.money ?? 0) > 0).length, cond.count ?? 0);
    case 'castles':
      return count(controlledCastles(state, clan, data).length, cond.count ?? 0);
    case 'battlesWon':
      return count(c.battlesWon, cond.count ?? 0);
    case 'beatLeader':
      return count(c.beatLeader ? 1 : 0, 1);
    case 'envoy':
      return count(c.envoyReady ? 1 : 0, 1);
    case 'allianceSeasons':
      return count(c.ally ? c.allianceSeasons : 0, cond.count ?? 0);
    case 'giveRice': {
      const rivals = state.seats.some((r) => r !== clan);
      return { have: Math.min(c.rice, cond.amount ?? 0), need: cond.amount ?? 0, met: rivals && c.rice >= (cond.amount ?? 0) };
    }
    case 'tradeZoneShips':
      return count(data.rules.harvest.tradeZones.filter((z) => unitsAt(state, z, clan, 'ship') > 0).length, cond.count ?? 0);
    case 'tenkaFubu': {
      // Demo reading: Kyoto plus 2 other castles within two provinces of it (only Ōmi is next to Kyoto).
      const ring = kyotoRing(data, 2);
      const castles = controlledCastles(state, clan, data).filter((p) => ring.has(p)).length;
      const kyoto = owned.includes(data.rules.game.kyoto);
      return { have: castles + (kyoto ? 1 : 0), need: 3, met: kyoto && castles >= 2 };
    }
    case 'unifyKyushu': {
      const core = cond.provinces ?? [];
      const held = core.filter((p) => owned.includes(p)).length;
      const extra = owned.filter((p) => !core.includes(p)).length;
      const need = core.length + (cond.extra ?? 0);
      return { have: held + Math.min(extra, cond.extra ?? 0), need, met: held === core.length && extra >= (cond.extra ?? 0) };
    }
    default:
      throw new EngineError(`Unknown agenda condition ${cond.type}`);
  }
}

export interface AgendaChoice {
  province?: string;
  marketIndex?: number;
  target?: ClanId;
}

/** Play Agenda (free action): reveal a completed agenda and take its reward. */
export function playAgenda(state: GameState, data: GameData, clan: ClanId, card: string, choice: AgendaChoice): void {
  const def = cardDef(data, card);
  if (def.type !== 'agenda') throw new EngineError(`${def.name} isn't an agenda`);
  const c = clanState(state, clan);
  if (!c.hand.includes(card)) throw new EngineError(`${def.name} isn't in your hand`);
  if (!agendaProgress(state, data, clan, card).met) throw new EngineError(`${def.name}'s condition isn't met`);

  // Check every choice before anything changes.
  const cond = def.condition;
  if (cond?.type === 'giveRice') {
    if (!choice.target || choice.target === clan || !state.clans[choice.target]) throw new EngineError('Choose a rival to give rice to');
  }
  for (const r of def.reward ?? []) {
    if (r.type === 'musterFree' && r.where === 'oneCastle') {
      if (!choice.province || !controlledCastles(state, clan, data).includes(choice.province)) {
        throw new EngineError('Choose one of your castles for the free units');
      }
    }
    if (r.type === 'marketFree' && state.market.length > 0) {
      if (choice.marketIndex === undefined || !state.market[choice.marketIndex]) throw new EngineError('Choose a market card');
    }
  }

  takeFromHand(state, data, clan, card);
  log(state, data, `${data.clans[clan].name} reveals ${def.name}: ${def.text}`, { kind: 'agenda', clan, card });
  if (cond?.type === 'giveRice' && choice.target) {
    const amount = cond.amount ?? 0;
    c.rice -= amount;
    clanState(state, choice.target).rice += amount;
    log(state, data, `${data.clans[clan].name} gives ${amount} rice to ${data.clans[choice.target].name}.`);
  }
  for (const r of def.reward ?? []) applyReward(state, data, clan, r, choice);
}

/** Free units at a castle, as many as the pool allows. */
export function musterFree(state: GameState, data: GameData, clan: ClanId, province: string, unit: Effect['unit'], count: number): number {
  if (!unit) return 0;
  const n = Math.min(count, poolRemaining(state, clan, data)[unit]);
  if (n <= 0) return 0;
  if (data.units[unit].domain === 'sea') {
    const port = data.provinceById[province]?.port;
    if (!port) return 0;
    addUnits(state, port, clan, { [unit]: n });
  } else {
    addUnits(state, province, clan, { [unit]: n });
  }
  log(state, data, `${data.clans[clan].name} musters ${n} free ${data.units[unit].name.toLowerCase()} at ${data.provinceById[province]?.name}.`);
  return n;
}

function applyReward(state: GameState, data: GameData, clan: ClanId, r: Effect, choice: AgendaChoice): void {
  const c = clanState(state, clan);
  const name = data.clans[clan].name;
  switch (r.type) {
    case 'gainMoney':
      c.money += r.amount ?? 0;
      log(state, data, `${name} gains ${r.amount} money.`);
      return;
    case 'gainRice':
      c.rice += r.amount ?? 0;
      log(state, data, `${name} gains ${r.amount} rice.`);
      return;
    case 'turmoil':
      addTurmoil(state, data, r.amount ?? 0, `${name}'s agenda`);
      return;
    case 'musterFree': {
      const castles = r.where === 'everyCastle' ? controlledCastles(state, clan, data) : [choice.province as string];
      for (const p of castles) musterFree(state, data, clan, p, r.unit, r.count ?? 1);
      return;
    }
    case 'marketFree':
      if (choice.marketIndex !== undefined && state.market[choice.marketIndex]) takeMarketCard(state, data, clan, choice.marketIndex, 0);
      return;
    case 'kyotoDie':
      c.kyotoDice += r.amount ?? 1;
      log(state, data, `${name} gets +${r.amount ?? 1} die in its next battle in Kyoto.`);
      return;
    case 'routEnemyShips':
      for (const z of data.rules.harvest.tradeZones) {
        if (unitsAt(state, z, clan, 'ship') === 0) continue;
        for (const owner of ownersAt(state, z)) {
          if (owner === clan || owner === NEUTRAL || c.ally === owner) continue;
          const n = routAll(state, data, z, owner);
          if (n) log(state, data, `${data.clans[owner].name}'s ${n} ship(s) in ${z} are routed.`);
        }
      }
      return;
    default:
      throw new EngineError(`Unknown reward ${r.type}`);
  }
}

// ---- Defaults --------------------------------------------------------------

/** Highest-value card (first on ties). */
export function bestCard(data: GameData, cards: string[]): string | null {
  let best: string | null = null;
  for (const id of cards) if (best === null || (data.cards[id]?.value ?? 0) > (data.cards[best]?.value ?? 0)) best = id;
  return best;
}
