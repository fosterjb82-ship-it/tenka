// Seasonal events (spec section 9): one deck per season, drawn at the start of
// the season, reshuffled when empty. Each card is a list of typed effects;
// most set a modifier in state.mods that the rules read later.

import { addToMarket } from './cards';
import type { Effect, GameData } from './data';
import { addUnits, countOf, ownersAt, removeUnits, totalCount, unitsAt } from './forces';
import { clanState, controlledProvinces, currentSeason, provinceLeaders } from './queries';
import { nextInt, shuffle } from './rng';
import { NEUTRAL, UNIT_TYPES, type ClanId, type GameState, type Modifiers, type Season, type UnitType } from './types';
import { addTurmoil, log, routAll, setController } from './util';

export function freshSeasonMods(): Modifiers['season'] {
  return {
    noMarchInto: [],
    noSea: false,
    peasantLevy: 0,
    marketDiscount: 0,
    roninForHire: 0,
    harshWinter: 0,
    upkeepDiscount: 0,
    famine: false,
  };
}

export function freshMods(): Modifiers {
  return {
    season: freshSeasonMods(),
    harvest: { riceProvinceBonus: 0, ricePenalty: 0 },
    year: { tradeBonus: 0 },
    nextSpring: { noMarchInto: [] },
  };
}

/** New, shuffled event decks. */
export function freshEventDecks(state: GameState, data: GameData): GameState['events'] {
  const decks = {} as Record<Season, string[]>;
  const discards = {} as Record<Season, string[]>;
  for (const season of data.rules.seasons) {
    decks[season] = shuffle(state, [...(data.eventDecks[season] ?? [])]);
    discards[season] = [];
  }
  return { decks, discards, current: null };
}

/** Draw and apply this season's event. */
export function drawEvent(state: GameState, data: GameData): void {
  const season = currentSeason(state, data);
  const ev = state.events;
  if ((ev.decks[season]?.length ?? 0) === 0) {
    ev.decks[season] = shuffle(state, [...(ev.discards[season] ?? [])]);
    ev.discards[season] = [];
  }
  const id = ev.decks[season]?.shift();
  if (!id) return;
  ev.discards[season]?.push(id);
  ev.current = id;
  const def = data.events[id];
  if (!def) return;
  log(state, data, `Event: ${def.name}. ${def.text}`, { kind: 'event', event: id });
  for (const e of def.effects) applyEvent(state, data, e);
  if (def.nanban) {
    for (const clan of state.seats) {
      if (data.clans[clan].passive !== 'nanbanBonus') continue;
      clanState(state, clan).money += 1;
      log(state, data, `${data.clans[clan].name} gains 1 money from the Nanban traders.`);
    }
  }
}

function controllerOf(state: GameState, province: string): ClanId | null {
  const c = state.provinces[province]?.controller;
  return c && c !== NEUTRAL ? c : null;
}

function applyEvent(state: GameState, data: GameData, e: Effect): void {
  const m = state.mods;
  switch (e.type) {
    case 'harvestRicePerProvince':
      m.harvest.riceProvinceBonus += e.amount ?? 0;
      return;
    case 'harvestRicePenalty':
      m.harvest.ricePenalty += e.amount ?? 0;
      return;
    case 'peasantLevy':
      m.season.peasantLevy = e.max ?? 2;
      return;
    case 'roninForHire':
      m.season.roninForHire = e.max ?? 2;
      return;
    case 'marketDiscount':
      m.season.marketDiscount += e.amount ?? 1;
      return;
    case 'tradeBonus':
      m.year.tradeBonus += e.amount ?? 1;
      return;
    case 'harshWinter':
      m.season.harshWinter += e.rice ?? 1;
      return;
    case 'upkeepDiscount':
      m.season.upkeepDiscount += e.rice ?? 1;
      return;
    case 'famine':
      m.season.famine = true;
      return;
    case 'noSea':
      m.season.noSea = true;
      return;
    case 'noMarchInto':
      if (e.when === 'nextSpring') m.nextSpring.noMarchInto.push(...(e.provinces ?? []));
      else m.season.noMarchInto.push(...(e.provinces ?? []));
      return;
    case 'turmoil':
      addTurmoil(state, data, e.amount ?? 0, 'event');
      return;
    case 'controllerGains': {
      const clan = controllerOf(state, e.province ?? '');
      if (!clan) return;
      clanState(state, clan).money += e.money ?? 0;
      log(state, data, `${data.clans[clan].name} gains ${e.money} money.`);
      return;
    }
    case 'allGain':
      for (const clan of state.seats) {
        const c = clanState(state, clan);
        c.rice += e.rice ?? 0;
        c.money += e.money ?? 0;
      }
      return;
    case 'leaderLoses':
      for (const clan of provinceLeaders(state)) {
        const c = clanState(state, clan);
        const n = Math.min(c.money, e.money ?? 0);
        c.money -= n;
        log(state, data, `${data.clans[clan].name} loses ${n} money.`);
      }
      return;
    case 'courtIntrigue': {
      const byMoney = [...state.order].sort((a, b) => clanState(state, b).money - clanState(state, a).money);
      const rich = byMoney[0];
      const poor = byMoney[byMoney.length - 1];
      if (!rich || !poor || clanState(state, rich).money === clanState(state, poor).money) return;
      const n = Math.min(clanState(state, rich).money, e.money ?? 0);
      clanState(state, rich).money -= n;
      clanState(state, poor).money += n;
      log(state, data, `${data.clans[rich].name} pays ${n} money to ${data.clans[poor].name}.`);
      return;
    }
    case 'marketAdd': {
      if (!state.options.cards || !e.card) return;
      const card = `${e.card}_${Math.max(2, state.era)}`;
      if (!data.cards[card]) return;
      addToMarket(state, data, card);
      log(state, data, `${data.cards[card]?.name} joins the market.`);
      return;
    }
    case 'routShips':
      for (const z of e.zones ?? []) {
        for (const owner of ownersAt(state, z)) {
          const n = routAll(state, data, z, owner);
          if (n && owner !== NEUTRAL) log(state, data, `${data.clans[owner].name}'s ${n} ship(s) in ${z} are routed.`);
        }
      }
      return;
    case 'plague':
      for (const clan of state.order) plague(state, data, clan);
      return;
    case 'uprising':
      uprising(state, data, e);
      return;
  }
}

/** Plague in Camp: the clan's largest stack loses its cheapest unit (back to the pool, not the Fallen pile). */
function plague(state: GameState, data: GameData, clan: ClanId): void {
  let best: { at: string; n: number } | null = null;
  for (const at of [...Object.keys(state.provinces), ...Object.keys(state.seaZones)]) {
    const n = unitsAt(state, at, clan) - unitsAt(state, at, clan, 'daimyo');
    if (n > 0 && (!best || n > best.n)) best = { at, n };
  }
  if (!best) return;
  const f = (state.provinces[best.at] ?? state.seaZones[best.at])?.forces[clan];
  const cost = (t: UnitType) => data.units[t].cost.rice + data.units[t].cost.money;
  const order = UNIT_TYPES.filter((t) => t !== 'daimyo').sort((a, b) => cost(a) - cost(b));
  for (const routed of [true, false]) {
    for (const t of order) {
      if (countOf(routed ? f?.routed : f?.ready, t) === 0) continue;
      removeUnits(state, best.at, clan, t, 1, routed);
      log(state, data, `${data.clans[clan].name} loses 1 ${data.units[t].name.toLowerCase()} to plague.`);
      return;
    }
  }
}

/**
 * Ikkō-ikki Uprising: neutral ashigaru rise in Echizen or Kii if nobody holds
 * it; otherwise in the weakest empty province of that holder, which turns
 * neutral. If the holder has no empty province, the rising fails.
 */
function uprising(state: GameState, data: GameData, e: Effect): void {
  const candidates = e.provinces ?? [];
  const pick = candidates[nextInt(state, candidates.length)];
  if (!pick) return;
  const units = e.units ?? { ashigaru: 2 };
  const holder = controllerOf(state, pick);
  let at: string | undefined;
  if (!holder && ownersAt(state, pick).length === 0) {
    at = pick;
  } else if (holder) {
    const value = (id: string) => (data.provinceById[id]?.rice ?? 0) + (data.provinceById[id]?.money ?? 0);
    at = controlledProvinces(state, holder)
      .filter((id) => ownersAt(state, id).length === 0 && id !== data.rules.game.kyoto)
      .sort((a, b) => Number(!!data.provinceById[a]?.castle) - Number(!!data.provinceById[b]?.castle) || value(a) - value(b) || a.localeCompare(b))[0];
  }
  if (!at) {
    log(state, data, `The rising in ${data.provinceById[pick]?.name} finds no foothold.`);
    return;
  }
  addUnits(state, at, NEUTRAL, units);
  log(state, data, `${totalCount(units)} rebel ashigaru rise in ${data.provinceById[at]?.name}.`);
  setController(state, data, at, NEUTRAL);
}
