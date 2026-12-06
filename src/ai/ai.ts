// Rule-based AI (spec section 12). Every legal-looking move is scored by the
// spec's priorities — defend, win now, Kyoto, expand, attack, build, economy —
// and the best one is played. Decisions (support, tactics, draft, alliances…)
// have their own rules. The AI is a pure function of the game state: its
// "noise" comes from a hash of the state, so games still replay exactly.

import {
  activeClan,
  agendaProgress,
  allianceBlock,
  clanState,
  controlledCastles,
  controlledProvinces,
  currentBattle,
  currentSeason,
  daimyoDice,
  defaultData,
  defaultResponse,
  estimateBattle,
  estimateFrom,
  harvestIncome,
  kyotoHolder,
  marketPrice,
  musterCost,
  musterLimit,
  NEUTRAL,
  ownersAt,
  playableTactics,
  poolRemaining,
  provinceLeaders,
  supportUnits,
  unitDice,
  unitsAt,
  upgradeCost,
  upkeepBill,
  validateAction,
  UNIT_TYPES,
  type Action,
  type Battle,
  type ClanId,
  type Decision,
  type Difficulty,
  type GameData,
  type GameState,
  type Owner,
  type Side,
  type UnitCounts,
  type UnitType,
} from '../engine';

// ---- Tuning ----------------------------------------------------------------

export interface Profile {
  /** Random spread added to each move's score. */
  noise: number;
  /** Least estimated win chance to attack (Kyoto has its own). */
  attackOdds: number;
  kyotoOdds: number;
  /** Simulated battles per odds estimate. */
  samples: number;
  /** Hard: knows when the game is about to end and throws everything at holding Kyoto then. */
  endgame: boolean;
}

export const PROFILES: Record<Difficulty, Profile> = {
  easy: { noise: 3, attackOdds: 0.7, kyotoOdds: 0.65, samples: 60, endgame: false },
  normal: { noise: 0.6, attackOdds: 0.65, kyotoOdds: 0.6, samples: 120, endgame: false },
  hard: { noise: 0, attackOdds: 0.6, kyotoOdds: 0.6, samples: 250, endgame: true },
};

export function profileOf(s: GameState, clan: ClanId): Profile {
  return PROFILES[s.clans[clan]?.difficulty ?? 'normal'];
}

/** Expected hits per die (spec: ashigaru 0.33, samurai/cavalry/ship 0.5). */
const HIT: Record<UnitType, number> = { ashigaru: 0.33, samurai: 0.5, cavalry: 0.5, arquebusier: 0.55, ship: 0.5, daimyo: 0.5 };

/** Rough fighting strength of some units (expected hits per roll). */
export function strength(data: GameData, owner: Owner, units: UnitCounts, attacking: boolean): number {
  let n = 0;
  for (const t of UNIT_TYPES) {
    const k = units[t] ?? 0;
    if (k === 0) continue;
    n += t === 'daimyo' ? daimyoDice(data, owner) * HIT.daimyo : k * unitDice(data, owner, t, attacking) * HIT[t];
  }
  return n;
}

// ---- Small helpers ---------------------------------------------------------

/** Deterministic pseudo-random number in [0, 1) from the state and a key. */
function hash01(s: GameState, key: string): number {
  let h = (s.rng ^ (s.log.length * 2654435761)) >>> 0;
  for (let i = 0; i < key.length; i++) h = Math.imul(h ^ key.charCodeAt(i), 16777619) >>> 0;
  h ^= h >>> 15;
  h = Math.imul(h, 0x2c1b3c6d) >>> 0;
  h ^= h >>> 12;
  return (h >>> 0) / 4294967296;
}

function ready(s: GameState, at: string, owner: Owner): UnitCounts {
  return (s.provinces[at] ?? s.seaZones[at])?.forces[owner]?.ready ?? {};
}

function count(units: UnitCounts, skipDaimyo = false): number {
  return UNIT_TYPES.reduce((n, t) => n + (skipDaimyo && t === 'daimyo' ? 0 : (units[t] ?? 0)), 0);
}

function land(units: UnitCounts): UnitCounts {
  const out: UnitCounts = {};
  for (const t of UNIT_TYPES) if (t !== 'ship' && (units[t] ?? 0) > 0) out[t] = units[t];
  return out;
}

function hostileTo(s: GameState, clan: ClanId, owner: Owner): boolean {
  return owner !== clan && (owner === NEUTRAL || s.clans[clan]?.ally !== owner);
}

/** Strength of non-allied clan armies next to a province, as attackers. */
function threatTo(s: GameState, data: GameData, clan: ClanId, at: string): number {
  let t = 0;
  for (const n of data.provinceById[at]?.neighbors ?? []) {
    for (const o of ownersAt(s, n)) {
      if (o === NEUTRAL || !hostileTo(s, clan, o)) continue;
      t = Math.max(t, strength(data, o, land(ready(s, n, o)), true));
    }
  }
  return t;
}

/** How far short a castle's defence falls of the biggest adjacent enemy army (0 = safe). */
function castleDeficit(s: GameState, data: GameData, clan: ClanId, at: string): number {
  const defence = strength(data, clan, land(ready(s, at, clan)), false) + (s.provinces[at]?.fortify ?? 0) * 0.6;
  return Math.max(0, threatTo(s, data, clan, at) - defence);
}

/** The game could end at the close of this season or the next: final era with turmoil near its cap, or the final year. */
export function endgameNear(s: GameState, data: GameData): boolean {
  const { eras, yearCap } = data.rules.game;
  if (s.era >= eras && (s.eraEnding || s.turmoil >= data.rules.turmoil.max - 3)) return true;
  return s.year >= yearCap && s.seasonIndex >= 2;
}

const distCache = new WeakMap<GameData, Record<string, number>>();
/** Province steps to Kyoto. */
function kyotoDistance(data: GameData): Record<string, number> {
  const cached = distCache.get(data);
  if (cached) return cached;
  const kyoto = data.rules.game.kyoto;
  const dist: Record<string, number> = { [kyoto]: 0 };
  const queue = [kyoto];
  while (queue.length) {
    const p = queue.shift() as string;
    for (const n of data.provinceById[p]?.neighbors ?? []) {
      if (dist[n] === undefined) {
        dist[n] = (dist[p] ?? 0) + 1;
        queue.push(n);
      }
    }
  }
  distCache.set(data, dist);
  return dist;
}

/** Rice the clan needs to keep back so next Winter's upkeep is covered. */
function riceReserve(s: GameState, data: GameData, clan: ClanId, extraLand = 0): number {
  const bill = upkeepBill(s, clan, data);
  const need = bill.rice + Math.ceil(extraLand / data.rules.upkeep.landUnitsPerRice);
  const season = currentSeason(s, data);
  const harvest = season === 'winter' ? 0 : harvestIncome(s, clan, data).rice;
  return Math.max(0, need - harvest);
}

// ---- Entry point -----------------------------------------------------------

/** The AI's move for whoever the engine is waiting on. */
export function aiAction(s: GameState, data: GameData = defaultData): Action {
  const d = s.pending[0];
  if (d) return decide(s, data, d);
  const clan = activeClan(s) as ClanId;
  const action = chooseAction(s, data, clan);
  // Never get stuck on a move the rules refuse: rest instead.
  return validateAction(s, action, data) ? { type: 'rest', clan, why: 'rests' } : action;
}

// ---- Actions ---------------------------------------------------------------

interface Candidate {
  action: Action;
  score: number;
  why: string;
}

function chooseAction(s: GameState, data: GameData, clan: ClanId): Action {
  const c = clanState(s, clan);
  const p = profileOf(s, clan);

  // Free actions first.
  const agenda = agendaToReveal(s, data, clan);
  if (agenda) return agenda;
  const reserve = riceReserve(s, data, clan);
  if (!c.soldRiceThisSeason && c.money < 3 && c.rice >= reserve + 5) {
    return { type: 'sellRice', clan, money: c.rice >= reserve + 8 ? 2 : 1, why: 'sells spare rice' };
  }

  const cands: Candidate[] = [
    ...marchCandidates(s, data, clan, p),
    ...seaMarchCandidates(s, data, clan, p),
    ...navalCandidates(s, data, clan, p),
    ...musterCandidates(s, data, clan),
    ...fortifyCandidates(s, data, clan),
    ...cardCandidates(s, data, clan),
    ...allianceCandidates(s, data, clan),
    { action: { type: 'rest', clan }, score: c.rice < reserve ? 2 : 1, why: 'rests' },
  ];
  let best: Candidate | null = null;
  for (const cand of cands) {
    const score = cand.score + (p.noise ? (hash01(s, JSON.stringify(cand.action)) - 0.5) * p.noise : 0);
    if (validateAction(s, cand.action, data)) continue;
    if (!best || score > best.score) best = { ...cand, score };
  }
  const pick = best as Candidate;
  return { ...pick.action, why: pick.why };
}

function placeName(data: GameData, id: string): string {
  return data.provinceById[id]?.name ?? id;
}

/** A completed agenda to reveal, with its choices filled in. */
function agendaToReveal(s: GameState, data: GameData, clan: ClanId): Action | null {
  const c = clanState(s, clan);
  const castles = controlledCastles(s, clan, data);
  // Free units go where they're needed most: the most threatened castle, else home.
  const castle = [...castles].sort((a, b) => castleDeficit(s, data, clan, b) - castleDeficit(s, data, clan, a))[0];
  const target = castleDeficit(s, data, clan, castle ?? '') > 0 ? castle : castles.includes(data.clans[clan].home) ? data.clans[clan].home : castle;
  for (const card of c.hand) {
    const def = data.cards[card];
    if (def?.type !== 'agenda' || !agendaProgress(s, data, clan, card).met) continue;
    if (def.reward?.some((r) => r.type === 'musterFree' && r.where === 'oneCastle') && !target) continue;
    const marketIndex = s.market.length ? bestMarketIndex(s, data, clan) : undefined;
    // Salt to the Enemy: feed the weakest rival, never the leader.
    const rivals = s.seats.filter((r) => r !== clan);
    const poorest = [...rivals].sort((a, b) => controlledProvinces(s, a).length - controlledProvinces(s, b).length)[0];
    return { type: 'playAgenda', clan, card, province: target, marketIndex, target: poorest, why: `reveals ${def.name}` };
  }
  return null;
}

function bestMarketIndex(s: GameState, data: GameData, clan: ClanId): number {
  let best = 0;
  s.market.forEach((m, i) => {
    if (cardScore(s, data, clan, m.card) > cardScore(s, data, clan, (s.market[best] as { card: string }).card)) best = i;
  });
  return best;
}

function marchCandidates(s: GameState, data: GameData, clan: ClanId, p: Profile): Candidate[] {
  const out: Candidate[] = [];
  const c = clanState(s, clan);
  const owned = controlledProvinces(s, clan);
  const kyoto = data.rules.game.kyoto;
  const holdsKyoto = kyotoHolder(s, data) === clan;
  const need = data.rules.game.dominationProvinces + 1;
  const dist = kyotoDistance(data);
  const leaders = provinceLeaders(s);
  const closed = s.mods.season.noMarchInto;
  const endgame = p.endgame && endgameNear(s, data);

  for (const from of Object.keys(s.provinces)) {
    const army = land(ready(s, from, clan));
    const movable = count(army, true);
    if (movable === 0) continue;
    if (endgame && from === kyoto && holdsKyoto) continue; // sit tight in Kyoto
    const fromDef = data.provinceById[from];
    const isCastle = !!fromDef?.castle;
    const fromDeficit = isCastle ? castleDeficit(s, data, clan, from) : 0;

    for (const to of fromDef?.neighbors ?? []) {
      if (closed.includes(to)) continue;
      const def = data.provinceById[to];
      if (!def) continue;
      const others = ownersAt(s, to).filter((o) => o !== clan);
      const controller = s.provinces[to]?.controller;
      const allyThere = c.ally !== null && (others.includes(c.ally) || controller === c.ally);
      // Betray only for Kyoto in the later eras.
      const betrayal = allyThere && !(to === kyoto && s.era >= 2);
      if (betrayal) continue;
      const gainsProvince = controller !== clan;
      const winNow = gainsProvince && (holdsKyoto || to === kyoto) && owned.length + 1 >= need;

      if (others.length === 0) {
        // Reinforce a threatened castle of ours.
        if (controller === clan) {
          const deficit = def.castle ? castleDeficit(s, data, clan, to) : 0;
          if (endgame && to === kyoto && from !== kyoto) {
            out.push({ action: { type: 'march', clan, from, to, units: keepGarrison(army, isCastle) }, score: 9, why: `holds Kyoto for the endgame` });
          } else if (deficit > 0 && fromDeficit === 0) {
            out.push({ action: { type: 'march', clan, from, to, units: keepGarrison(army, isCastle) }, score: 6 + deficit, why: `reinforces ${def.name}` });
          } else if (s.era >= 2 && movable >= 3 && (dist[to] ?? 9) < (dist[from] ?? 9) && fromDeficit === 0) {
            out.push({ action: { type: 'march', clan, from, to, units: keepGarrison(army, isCastle) }, score: 1.5 + s.era * 0.5, why: `gathers toward Kyoto` });
          }
          continue;
        }
        // Expand into an empty province.
        const send = expansionParty(army, isCastle, fromDeficit);
        if (!send) continue;
        let score = 3 + (def.castle ? 3 : 0) + (c.money < 3 ? def.money * 1.5 + def.rice * 0.5 : def.rice + def.money * 0.7);
        if (to === kyoto) score += 6;
        if (winNow) score += 30;
        out.push({ action: { type: 'march', clan, from, to, units: send }, score, why: `expands into ${def.name}` });
        continue;
      }

      // Attack.
      const all = isCastle && fromDeficit > 0 ? null : army;
      if (!all) continue;
      const defender = others[0] as Owner;
      const est = estimateBattle(s, data, { attacker: clan, location: to, army: all }, p.samples);
      const odds = est.attackerWins;
      const threshold = to === kyoto ? (endgame ? 0.35 : p.kyotoOdds) : p.attackOdds;
      if (odds < threshold && !winNow) continue;
      if (winNow && odds < 0.4) continue;
      let score = 4 + odds * 4 + (def.castle ? 2 : 0) + def.rice * 0.3 + def.money * 0.3 - est.attackerLosses * 0.4;
      if (to === kyoto) score += endgame ? 15 : s.era >= 2 ? 7 : 2;
      if (defender !== NEUTRAL && leaders.includes(defender)) score += 2;
      if (allyThere) score -= 2;
      if (winNow) score += 30;
      out.push({
        action: { type: 'march', clan, from, to, units: all },
        score,
        why: `attacks ${def.name} (${Math.round(odds * 100)}% to win)`,
      });
    }
  }
  return out;
}

/** The units that leave a province: a castle keeps one unit (and the daimyo) behind. */
function keepGarrison(army: UnitCounts, isCastle: boolean): UnitCounts {
  if (!isCastle) return army;
  const out: UnitCounts = { ...army };
  delete out.daimyo;
  const keep = (['ashigaru', 'samurai', 'arquebusier', 'cavalry'] as UnitType[]).find((t) => (out[t] ?? 0) > 0);
  if (keep && count(out) > 1) out[keep] = (out[keep] ?? 0) - 1;
  return count(out) > 0 ? out : army;
}

/** One cheap unit to claim an empty province, or null if it can't be spared. */
function expansionParty(army: UnitCounts, isCastle: boolean, deficit: number): UnitCounts | null {
  const movable = count(army, true);
  if (deficit > 0 || (isCastle && movable < 2)) return null;
  const one = (['ashigaru', 'samurai', 'cavalry', 'arquebusier'] as UnitType[]).find((t) => (army[t] ?? 0) > 0);
  return one ? { [one]: 1 } : null;
}

/** Landing provinces reachable by Sea March from `from`, each with the shortest route through zones holding our ships. */
function seaRoutes(s: GameState, data: GameData, clan: ClanId, from: string): { to: string; path: string[] }[] {
  const ships = (z: string) => ready(s, z, clan).ship ?? 0;
  const out: { to: string; path: string[] }[] = [];
  const seen = new Set<string>([from, ...(data.provinceById[from]?.neighbors ?? [])]);
  const prev = new Map<string, string | null>();
  const queue: string[] = [];
  for (const z of data.provinceById[from]?.seaZones ?? []) {
    if (ships(z) > 0) {
      prev.set(z, null);
      queue.push(z);
    }
  }
  while (queue.length) {
    const z = queue.shift() as string;
    const path: string[] = [];
    for (let at: string | null = z; at; at = prev.get(at) ?? null) path.unshift(at);
    for (const to of data.seaZoneById[z]?.coastalProvinces ?? []) {
      if (seen.has(to)) continue;
      seen.add(to);
      out.push({ to, path });
    }
    for (const n of data.seaZoneById[z]?.neighbors ?? []) {
      if (!prev.has(n) && ships(n) > 0) {
        prev.set(n, z);
        queue.push(n);
      }
    }
  }
  return out;
}

/** Sea March: expand, attack, or (from Era II) carry an army toward Kyoto. */
function seaMarchCandidates(s: GameState, data: GameData, clan: ClanId, p: Profile): Candidate[] {
  if (s.mods.season.noSea) return [];
  const out: Candidate[] = [];
  const c = clanState(s, clan);
  const dist = kyotoDistance(data);
  for (const from of Object.keys(s.provinces)) {
    const army = land(ready(s, from, clan));
    const movable = count(army, true);
    const fromDef = data.provinceById[from];
    if (movable === 0 || !fromDef || fromDef.seaZones.length === 0) continue;
    if (fromDef.castle && castleDeficit(s, data, clan, from) > 0) continue;
    for (const { to, path } of seaRoutes(s, data, clan, from)) {
      if (s.mods.season.noMarchInto.includes(to)) continue;
      const def = data.provinceById[to]!;
      const controller = s.provinces[to]?.controller;
      const others = ownersAt(s, to).filter((o) => o !== clan);
      if (c.ally && (others.includes(c.ally) || controller === c.ally)) continue;
      const cap = (ready(s, path[0] as string, clan).ship ?? 0) * (data.units.ship.capacity ?? 3);
      const group = trimTo(keepGarrison(army, !!fromDef.castle), cap);
      const closer = (dist[to] ?? 9) < (dist[from] ?? 9) - 1;
      const action = (units: UnitCounts): Action => ({ type: 'seaMarch', clan, from, path, to, units });
      if (others.length === 0) {
        if (controller === clan) {
          if (s.era >= 2 && closer && movable >= 3) out.push({ action: action(group), score: 2 + s.era * 0.7, why: `ships an army toward Kyoto (${def.name})` });
          continue;
        }
        if (s.era >= 2 && closer && movable >= 3) {
          out.push({ action: action(group), score: 3 + s.era * 0.7 + (def.castle ? 2 : 0), why: `ships an army to ${def.name}, toward Kyoto` });
          continue;
        }
        const send = expansionParty(army, !!fromDef.castle, 0);
        if (send) out.push({ action: action(send), score: 2 + (def.castle ? 3 : 0) + def.rice * 0.6 + def.money * 0.6 - path.length * 0.3, why: `sails to ${def.name}` });
      } else {
        const odds = estimateBattle(s, data, { attacker: clan, location: to, army: group }, p.samples).attackerWins;
        const threshold = to === data.rules.game.kyoto ? p.kyotoOdds : p.attackOdds;
        if (odds < threshold + 0.05) continue;
        const score = 3.5 + odds * 4 + (def.castle ? 2 : 0) + (to === data.rules.game.kyoto && s.era >= 2 ? 7 : 0);
        out.push({ action: action(group), score, why: `lands at ${def.name} (${Math.round(odds * 100)}% to win)` });
      }
    }
  }
  return out;
}

/** Steps from a sea zone's nearest coast to Kyoto (99: no land route). */
function zoneDistance(data: GameData, zone: string): number {
  const dist = kyotoDistance(data);
  return Math.min(99, ...(data.seaZoneById[zone]?.coastalProvinces ?? []).map((p) => dist[p] ?? 99));
}

/** Naval Move: claim trade zones, spread ships toward Kyoto to carry armies, attack weaker fleets. */
function navalCandidates(s: GameState, data: GameData, clan: ClanId, p: Profile): Candidate[] {
  if (s.mods.season.noSea) return [];
  const out: Candidate[] = [];
  const owned = new Set(controlledProvinces(s, clan));
  const trade = data.rules.harvest.tradeZones;
  for (const from of Object.keys(s.seaZones)) {
    const ships = ready(s, from, clan).ship ?? 0;
    if (ships === 0) continue;
    const fromTrades = trade.includes(from) && data.seaZoneById[from]!.coastalProvinces.some((x) => owned.has(x) && data.provinceById[x]?.port === from);
    // Keep one ship on a paying trade route.
    const spare = fromTrades ? ships - 1 : ships;
    for (const to of data.seaZoneById[from]?.neighbors ?? []) {
      const enemies = ownersAt(s, to).filter((o) => o !== clan && hostileTo(s, clan, o));
      if (enemies.length > 0) {
        const odds = estimateBattle(s, data, { attacker: clan, location: to, army: { ship: ships } }, p.samples).attackerWins;
        if (odds >= p.attackOdds) out.push({ action: { type: 'navalMove', clan, from, to, ships }, score: 3 + odds * 3, why: `attacks the fleet in ${to} (${Math.round(odds * 100)}% to win)` });
        continue;
      }
      if (spare <= 0 || (ready(s, to, clan).ship ?? 0) > 0) continue;
      const tradePort = trade.includes(to) && data.seaZoneById[to]!.coastalProvinces.some((x) => owned.has(x) && data.provinceById[x]?.port === to);
      if (tradePort) {
        out.push({ action: { type: 'navalMove', clan, from, to, ships: 1 }, score: 3, why: `sends a ship to trade in ${to}` });
      } else if (zoneDistance(data, to) < zoneDistance(data, from) && (ships >= 2 || !fromTrades)) {
        out.push({ action: { type: 'navalMove', clan, from, to, ships: 1 }, score: 1.6 + (s.era >= 2 ? 1 : 0), why: `extends its sea lane to ${to}` });
      }
    }
  }
  return out;
}

/** The strongest units up to a capacity. */
function trimTo(units: UnitCounts, cap: number): UnitCounts {
  const out: UnitCounts = {};
  let left = cap;
  for (const t of ['daimyo', 'cavalry', 'arquebusier', 'samurai', 'ashigaru'] as UnitType[]) {
    const n = Math.min(left, units[t] ?? 0);
    if (n > 0) out[t] = n;
    left -= n;
  }
  return out;
}

function musterCandidates(s: GameState, data: GameData, clan: ClanId): Candidate[] {
  const out: Candidate[] = [];
  const c = clanState(s, clan);
  const pool = poolRemaining(s, clan, data);
  const myLand = Object.keys(s.provinces).reduce((n, p) => n + count(land(ready(s, p, clan)), true), 0);
  for (const castle of controlledCastles(s, clan, data)) {
    const def = data.provinceById[castle]!;
    const deficit = castleDeficit(s, data, clan, castle);
    const limit = musterLimit(s, data, clan, castle, { ship: 1 });
    const prefs: UnitType[] = [];
    if (c.unlocked.includes('arquebusier') && c.money >= 2) prefs.push('arquebusier');
    if (data.clans[clan].passive === 'cavalryDoubleMarch') prefs.push('cavalry');
    prefs.push('samurai', 'ashigaru');
    const units: UnitCounts = {};
    const shipsNow = Object.keys(s.seaZones).reduce((n, z) => n + unitsAt(s, z, clan, 'ship'), 0);
    const island = kyotoDistance(data)[data.clans[clan].home] === undefined;
    const wantShips = def.port ? (data.clans[clan].passive === 'navalPower' || island ? 3 : 1) : 0;
    if (shipsNow < wantShips && pool.ship > 0) units.ship = 1;
    for (let added = count(units); added < limit; ) {
      let placed = false;
      for (const t of prefs) {
        if ((units[t] ?? 0) >= pool[t]) continue;
        const trial = { ...units, [t]: (units[t] ?? 0) + 1 };
        const cost = musterCost(s, data, clan, trial);
        if (cost.money > c.money || cost.rice > c.rice - riceReserve(s, data, clan, count(land(trial), true))) continue;
        units[t] = trial[t];
        placed = true;
        added++;
        break;
      }
      if (!placed) break;
    }
    const n = count(units);
    if (n === 0) continue;
    const score = deficit > 0 ? 7 + deficit : 2.2 + n * 0.6 + (myLand < 5 ? 1 : 0);
    out.push({ action: { type: 'muster', clan, province: castle, units }, score, why: deficit > 0 ? `strengthens threatened ${def.name}` : `musters at ${def.name}` });
  }
  return out;
}

function fortifyCandidates(s: GameState, data: GameData, clan: ClanId): Candidate[] {
  const out: Candidate[] = [];
  const c = clanState(s, clan);
  const { fortifyCost, fortifyMax } = data.rules.economy;
  if (c.money < fortifyCost) return out;
  for (const castle of controlledCastles(s, clan, data)) {
    if ((s.provinces[castle]?.fortify ?? 0) >= fortifyMax) continue;
    const threat = threatTo(s, data, clan, castle);
    if (threat === 0) continue;
    const deficit = castleDeficit(s, data, clan, castle);
    const score = 2.5 + (deficit > 0 ? 3 : 0) + (castle === data.clans[clan].home ? 0.5 : 0) + (castle === data.rules.game.kyoto ? 2 : 0);
    out.push({ action: { type: 'fortify', clan, province: castle }, score, why: `fortifies frontier ${placeName(data, castle)}` });
  }
  return out;
}

function cardCandidates(s: GameState, data: GameData, clan: ClanId): Candidate[] {
  if (!s.options.cards) return [];
  const out: Candidate[] = [];
  const c = clanState(s, clan);
  for (const card of new Set(c.hand)) {
    const def = data.cards[card];
    if (def?.type !== 'upgrade' || upgradeCost(data, card) > c.money) continue;
    out.push({ action: { type: 'develop', clan, card }, score: 3.5 + def.value * 0.4, why: `develops ${def.name}` });
  }
  s.market.forEach((m, i) => {
    const value = cardScore(s, data, clan, m.card);
    const price = marketPrice(s, clan, i, data);
    if (value >= 3 && c.money >= price + 1) {
      out.push({ action: { type: 'trade', clan, index: i }, score: 1.5 + value * 0.3 - price * 0.2, why: `buys ${data.cards[m.card]?.name}` });
    }
  });
  return out;
}

function allianceCandidates(s: GameState, data: GameData, clan: ClanId): Candidate[] {
  const c = clanState(s, clan);
  if (s.era !== 1 || c.ally || s.round !== 0 || currentSeason(s, data) !== 'spring') return [];
  const myHome = data.provinceById[data.clans[clan].home];
  const leaders = provinceLeaders(s);
  const partner = s.seats.find(
    (x) => !allianceBlock(s, data, clan, x) && !leaders.includes(x) && !myHome?.neighbors.includes(data.clans[x].home),
  );
  return partner ? [{ action: { type: 'proposeAlliance', clan, target: partner }, score: 2.5, why: `seeks an alliance with ${data.clans[partner].name}` }] : [];
}

// ---- Cards -----------------------------------------------------------------

/** How much a card is worth to this clan now (draft, keep, buy). */
export function cardScore(s: GameState, data: GameData, clan: ClanId, card: string): number {
  const def = data.cards[card];
  if (!def) return 0;
  let v = def.value;
  if (def.type === 'agenda') {
    const p = agendaProgress(s, data, clan, card);
    v *= p.met ? 1.4 : 0.4 + 0.8 * Math.min(1, p.have / Math.max(1, p.need));
  } else if (def.type === 'tactic') {
    const cavalry = def.effects?.some((e) => e.type === 'cavalryDice' || e.type === 'cavalryDiceTotal');
    if (cavalry) v += data.clans[clan].passive === 'cavalryDoubleMarch' ? 1 : -1;
    if (def.requires === 'seaMarch' && data.clans[clan].passive !== 'navalPower') v -= 1;
  } else if (def.type === 'upgrade') {
    if (def.effects?.some((e) => e.type === 'unlockUnit') && clanState(s, clan).unlocked.includes('arquebusier')) v -= 3;
    v -= (def.cost?.money ?? 0) * 0.2;
  }
  return v;
}

function bestBy(cards: string[], score: (c: string) => number): string | null {
  let best: string | null = null;
  for (const c of cards) if (best === null || score(c) > score(best)) best = c;
  return best;
}

// ---- Decisions -------------------------------------------------------------

function decide(s: GameState, data: GameData, d: Decision): Action {
  const p = profileOf(s, d.clan);
  const noisy = (key: string) => (p.noise ? (hash01(s, key) - 0.5) * p.noise * 0.5 : 0);
  switch (d.type) {
    case 'draftPick': {
      const packet = s.draft?.packets[d.clan] ?? [];
      return { type: 'draftPick', clan: d.clan, card: bestBy(packet, (c) => cardScore(s, data, d.clan, c) + noisy(c)) as string };
    }
    case 'keepCard':
      return { type: 'keepCard', clan: d.clan, card: bestBy(clanState(s, d.clan).hand, (c) => cardScore(s, data, d.clan, c)) };
    case 'support':
      return { type: 'support', clan: d.clan, side: supportSide(s, data, d.clan, d.sides, p) };
    case 'tactic':
      return { type: 'tactic', clan: d.clan, card: chooseTactic(s, data, d.clan, d.side, p) };
    case 'allianceOffer': {
      const leaders = provinceLeaders(s);
      return { type: 'allianceOffer', clan: d.clan, accept: !leaders.includes(d.from) };
    }
    case 'allianceExit': {
      const ally = clanState(s, d.clan).ally;
      const leaders = provinceLeaders(s);
      return { type: 'allianceExit', clan: d.clan, leave: !!ally && leaders.includes(ally) && !leaders.includes(d.clan) };
    }
    default:
      return defaultResponse(s, data);
  }
}

/** Support our own battle when it helps; otherwise back the side that isn't the province leader, never against an ally; stay out if the support would likely be wasted. */
function supportSide(s: GameState, data: GameData, clan: ClanId, sides: Side[], p: Profile): Side | null {
  const b = currentBattle(s);
  if (clan === b.attacker || clan === b.defender) {
    // Our own battle: bring the neighbours in when they make a real difference (losing routs them).
    const side: Side = clan === b.attacker ? 'attacker' : 'defender';
    const samples = Math.min(80, p.samples);
    const win = (sup: Battle['supporters']) => {
      const o = estimateFrom(s, data, { ...b, supporters: sup }, samples).attackerWins;
      return side === 'attacker' ? o : 1 - o;
    };
    return win([...b.supporters, { clan, side }]) - win(b.supporters) >= 0.05 ? side : null;
  }
  const ally = clanState(s, clan).ally;
  const who = (side: Side): Owner => (side === 'attacker' ? b.attacker : b.defender);
  if (ally) {
    const mine = sides.find((side) => who(side) === ally);
    if (mine) return mine;
    // Never fight against the ally.
    sides = sides.filter((side) => who(side === 'attacker' ? 'defender' : 'attacker') !== ally);
  }
  const leaders = provinceLeaders(s);
  const choice = sides.find((side) => {
    const enemy = who(side === 'attacker' ? 'defender' : 'attacker');
    return enemy !== NEUTRAL && leaders.includes(enemy as ClanId) && !leaders.includes(clan);
  });
  if (!choice) return null;
  const odds = estimateFrom(s, data, { ...b, supporters: [...b.supporters, { clan, side: choice }] }, Math.min(80, p.samples)).attackerWins;
  const mineWins = choice === 'attacker' ? odds : 1 - odds;
  return mineWins >= 0.45 && supportUnits(s, data, b, clan).length > 0 ? choice : null;
}

/** The tactic that most raises the win chance (Lightning Strike saved for Kyoto or a home castle). */
function chooseTactic(s: GameState, data: GameData, clan: ClanId, side: Side, p: Profile): string | null {
  const b = currentBattle(s);
  const special = b.location === data.rules.game.kyoto || s.seats.some((c) => data.clans[c].home === b.location);
  const cards = playableTactics(s, data, b, side, clan).filter((c) => special || !c.startsWith('lightning_strike'));
  if (!cards.length) return null;
  const samples = Math.min(100, p.samples);
  const win = (t: Battle['tactics']) => {
    const o = estimateFrom(s, data, { ...b, tactics: t }, samples).attackerWins;
    return side === 'attacker' ? o : 1 - o;
  };
  const base = win({ attacker: null, defender: null });
  let best: { card: string; score: number } | null = null;
  for (const card of cards) {
    const gain = win({ attacker: null, defender: null, [side]: card }) - base; // the other side's card is face down
    const def = data.cards[card];
    // Effects the estimate can't see (cancelling, retreat, pursuit…) count by the card's value.
    const unseen = def?.effects?.some((e) => !['addDice', 'addGuards', 'castleCancel', 'casualtyOn', 'cavalryDice', 'cavalryDiceTotal', 'cavalryPierce'].includes(e.type));
    const score = gain * 10 + (unseen ? (def?.value ?? 0) * 0.3 : 0) + (card.startsWith('lightning_strike') ? 2 : 0);
    if (!best || score > best.score) best = { card, score };
  }
  return best && best.score > 0.3 ? best.card : null;
}
