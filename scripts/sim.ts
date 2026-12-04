// Headless simulation with a placeholder bot (the real AI is M5):
// grab empty neighbouring provinces, attack when the odds are good, muster
// when affordable, otherwise rest. Checks board invariants after every action.
//
//   npm run sim -- [games=20] [clans=6] [seed=1] [--no-neutral-turmoil]
import {
  activeClan,
  applyAction,
  clanState,
  clanUnitTotals,
  controlledCastles,
  createGame,
  defaultData as data,
  defaultResponse,
  estimateBattle,
  NEUTRAL,
  ownersAt,
  areAllied,
  poolRemaining,
  upkeepBill,
  UNIT_TYPES,
  type Action,
  type ClanId,
  type GameState,
  type UnitCounts,
  withRules,
} from '../src/engine';

function readyArmy(s: GameState, clan: ClanId, at: string): UnitCounts {
  return { ...(s.provinces[at]?.forces[clan]?.ready ?? {}) };
}

function botAction(s: GameState): Action {
  if (s.pending.length) return defaultResponse(s, data);
  const clan = activeClan(s) as ClanId;
  const c = clanState(s, clan);
  const mine = Object.keys(s.provinces).filter((p) => (s.provinces[p]?.forces[clan]?.ready ? true : false));

  // Attack the best-odds target at ≥ 65%, or walk into an empty province.
  let best: { action: Action; score: number } | null = null;
  for (const from of mine) {
    const army = readyArmy(s, clan, from);
    const movable = UNIT_TYPES.reduce((n, t) => n + (t === 'daimyo' ? 0 : (army[t] ?? 0)), 0);
    if (movable === 0) continue;
    for (const to of data.provinceById[from]?.neighbors ?? []) {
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
        const score = 3 + odds * 3 + (to === 'kyoto' ? 5 : 0) + (def.castle ? 2 : 0);
        if (!best || score > best.score) best = { action: { type: 'march', clan, from, to, units: army }, score };
      }
    }
  }
  if (best) return best.action;

  const castle = controlledCastles(s, clan, data)[0];
  const bill = upkeepBill(s, clan, data);
  if (castle && poolRemaining(s, clan, data).samurai > 0 && c.rice >= bill.rice + 4) {
    return { type: 'muster', clan, province: castle, units: { samurai: 1 } };
  }
  if (castle && poolRemaining(s, clan, data).ashigaru > 0 && c.rice >= bill.rice + 2) {
    return { type: 'muster', clan, province: castle, units: { ashigaru: 1 } };
  }
  return { type: 'rest', clan };
}

function checkInvariants(s: GameState): void {
  for (const id of s.seats) {
    const totals = clanUnitTotals(s, id);
    for (const t of UNIT_TYPES) {
      const fallen = s.fallen[id]?.[t] ?? 0;
      if (totals[t] + fallen > data.pieceLimits[t]) throw new Error(`${id} has ${totals[t]}+${fallen} ${t}`);
    }
    const c = clanState(s, id);
    if (c.rice < 0 || c.money < 0) throw new Error(`${id} resources negative`);
  }
  if (s.step === 'actions' || s.step === 'gameOver') {
    for (const [p, prov] of Object.entries(s.provinces)) {
      const owners = ownersAt(s, p);
      if (owners.length > 1) throw new Error(`${p} shared by ${owners.join(', ')}`);
      if (owners.length === 1 && prov.controller !== owners[0]) {
        throw new Error(`${p} held by ${owners[0]} but controlled by ${prov.controller}`);
      }
    }
  }
}

const args = process.argv.slice(2);
const flags = new Set(args.filter((a) => a.startsWith('--')));
const [games = 20, clans = 6, seed0 = 1] = args.filter((a) => !a.startsWith('--')).map(Number);
const gameData = flags.has('--no-neutral-turmoil') ? withRules(data, (r) => void (r.turmoil.neutralCastleCounts = false)) : data;
const wins: Record<string, number> = {};
let totalActions = 0;
let battles = 0;
const ends: Record<string, number> = {};
for (let g = 0; g < games; g++) {
  let s = createGame({
    seed: seed0 + g,
    players: data.seatOrder.slice(0, clans).map((clan) => ({ clan, controller: 'ai' as const, difficulty: 'normal' as const })),
  }, gameData);
  let n = 0;
  while (s.step !== 'gameOver') {
    s = applyAction(s, botAction(s), gameData);
    checkInvariants(s);
    if (++n > 100_000) throw new Error('Game did not end');
  }
  totalActions += n;
  battles += s.nextBattleId - 1;
  const w = s.winner!;
  wins[`${w.clan} (${w.type})`] = (wins[`${w.clan} (${w.type})`] ?? 0) + 1;
  const end = `Era ${s.era}, Year ${s.year}`;
  ends[end] = (ends[end] ?? 0) + 1;
}
console.log(`${games} games, ${clans} clans: avg ${(totalActions / games).toFixed(0)} actions and ${(battles / games).toFixed(1)} battles per game`);
console.table(wins);
console.table(ends);
