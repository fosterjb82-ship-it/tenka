// Placeholder AI (the real rule-based AI arrives in M5): reveal agendas as
// soon as they're met, grab empty neighbouring provinces, attack when the odds
// are good, develop upgrades, muster when affordable, buy a strong market
// card, propose an alliance in Era I, otherwise rest. Answers decisions with
// the engine defaults.

import {
  activeClan,
  agendaProgress,
  allianceBlock,
  areAllied,
  bestCard,
  marketPrice,
  provinceLeaders,
  upgradeCost,
  clanState,
  controlledCastles,
  defaultData,
  defaultResponse,
  estimateBattle,
  NEUTRAL,
  ownersAt,
  poolRemaining,
  UNIT_TYPES,
  upkeepBill,
  validateAction,
  type Action,
  type ClanId,
  type GameData,
  type GameState,
  type UnitCounts,
} from '../engine';

export function botAction(s: GameState, data: GameData = defaultData): Action {
  if (s.pending.length) return defaultResponse(s, data);
  const action = chooseAction(s, data);
  // Never get stuck on a move the rules refuse: rest instead.
  return validateAction(s, action, data) ? { type: 'rest', clan: action.clan } : action;
}

function chooseAction(s: GameState, data: GameData): Action {
  const clan = activeClan(s) as ClanId;
  const c = clanState(s, clan);
  const castles = controlledCastles(s, clan, data);
  const home = castles.includes(data.clans[clan].home) ? data.clans[clan].home : castles[0];

  // Free action first: any agenda that's ready.
  for (const card of c.hand) {
    if (data.cards[card]?.type !== 'agenda' || !agendaProgress(s, data, clan, card).met) continue;
    const marketIndex = s.market.length ? s.market.indexOf(s.market.find((m) => m.card === bestCard(data, s.market.map((x) => x.card)))!) : undefined;
    const rivals = s.seats.filter((r) => r !== clan);
    const target = [...rivals].sort((a, b) => controlledCastles(s, a, data).length - controlledCastles(s, b, data).length)[0];
    const needsCastle = data.cards[card]?.reward?.some((r) => r.type === 'musterFree' && r.where === 'oneCastle');
    if (needsCastle && !home) continue;
    return { type: 'playAgenda', clan, card, province: home, marketIndex, target };
  }
  const mine = Object.keys(s.provinces).filter((p) => s.provinces[p]?.forces[clan]?.ready);

  let best: { action: Action; score: number } | null = null;
  for (const from of mine) {
    const army: UnitCounts = { ...(s.provinces[from]?.forces[clan]?.ready ?? {}) };
    const movable = UNIT_TYPES.reduce((n, t) => n + (t === 'daimyo' ? 0 : (army[t] ?? 0)), 0);
    if (movable === 0) continue;
    for (const to of data.provinceById[from]?.neighbors ?? []) {
      if (s.mods.season.noMarchInto.includes(to)) continue;
      const owners = ownersAt(s, to).filter((o) => o !== clan);
      const def = data.provinceById[to]!;
      if (owners.some((o) => o !== NEUTRAL && areAllied(s, clan, o))) continue;
      if (owners.length === 0) {
        if (s.provinces[to]?.controller === clan) continue;
        const one = (['ashigaru', 'samurai', 'cavalry'] as const).find((t) => (army[t] ?? 0) > 0);
        if (!one || movable < 2) continue;
        const score = 1 + def.rice + def.money + (def.castle ? 2 : 0);
        if (!best || score > best.score) best = { action: { type: 'march', clan, from, to, units: { [one]: 1 } }, score };
      } else {
        const odds = estimateBattle(s, data, { attacker: clan, location: to, army }, 100).attackerWins;
        if (odds < 0.65) continue;
        const score = 3 + odds * 3 + (to === data.rules.game.kyoto ? 5 : 0) + (def.castle ? 2 : 0);
        if (!best || score > best.score) best = { action: { type: 'march', clan, from, to, units: army }, score };
      }
    }
  }
  const upgrade = bestCard(data, c.hand.filter((id) => data.cards[id]?.type === 'upgrade' && upgradeCost(data, id) <= c.money));
  if (upgrade && (!best || best.score < 5)) return { type: 'develop', clan, card: upgrade };
  if (best) return best.action;

  const castle = castles[0];
  const bill = upkeepBill(s, clan, data);
  const pool = poolRemaining(s, clan, data);
  if (castle && pool.samurai > 0 && c.rice >= bill.rice + 4) {
    return { type: 'muster', clan, province: castle, units: { samurai: 1 } };
  }
  if (castle && pool.ashigaru > 0 && c.rice >= bill.rice + 2) {
    return { type: 'muster', clan, province: castle, units: { ashigaru: 1 } };
  }
  const buy = s.market
    .map((m, i) => ({ i, value: data.cards[m.card]?.value ?? 0, price: marketPrice(s, clan, i, data) }))
    .filter((m) => m.value >= 3 && c.money >= m.price + 2)
    .sort((a, b) => b.value - a.value)[0];
  if (buy) return { type: 'trade', clan, index: buy.i };
  if (s.era === 1 && !c.ally) {
    const homeOf = (x: ClanId) => data.provinceById[data.clans[x].home];
    const partner = s.seats.find(
      (x) =>
        !allianceBlock(s, data, clan, x) &&
        !provinceLeaders(s).includes(x) &&
        !homeOf(clan)?.neighbors.includes(data.clans[x].home),
    );
    if (partner && s.round === 0) return { type: 'proposeAlliance', clan, target: partner };
  }
  return { type: 'rest', clan };
}
