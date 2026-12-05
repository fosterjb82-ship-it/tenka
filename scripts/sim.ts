// Headless simulation with the placeholder bot (the real AI is M5), with
// cards, events and alliances on. Checks board and card invariants after
// every action and prints per-game averages of card play.
//
//   npm run sim -- [games=20] [clans=6] [seed=1] [--no-neutral-turmoil]
import { botAction } from '../src/ai/bot';
import {
  applyAction,
  clanState,
  clanUnitTotals,
  createGame,
  defaultData as data,
  ownersAt,
  UNIT_TYPES,
  withRules,
  type GameState,
} from '../src/engine';

function checkInvariants(s: GameState): void {
  for (const id of s.seats) {
    const totals = clanUnitTotals(s, id);
    for (const t of UNIT_TYPES) {
      const fallen = s.fallen[id]?.[t] ?? 0;
      if (totals[t] + fallen > data.pieceLimits[t]) throw new Error(`${id} has ${totals[t]}+${fallen} ${t}`);
    }
    const c = clanState(s, id);
    if (c.rice < 0 || c.money < 0) throw new Error(`${id} resources negative`);
    for (const card of [...c.hand, ...c.upgrades]) if (!data.cards[card]) throw new Error(`${id} holds unknown card ${card}`);
  }
  if (s.market.length > data.rules.market.slots) throw new Error(`market has ${s.market.length} cards`);
  if (s.step === 'actions' && s.draft) throw new Error('draft still open during actions');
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
const cardStats: Record<string, number> = {};
const count = (key: string, n = 1) => void (cardStats[key] = (cardStats[key] ?? 0) + n);
for (let g = 0; g < games; g++) {
  let s = createGame({
    seed: seed0 + g,
    players: data.seatOrder.slice(0, clans).map((clan) => ({ clan, controller: 'ai' as const, difficulty: 'normal' as const })),
  }, gameData);
  let n = 0;
  while (s.step !== 'gameOver') {
    s = applyAction(s, botAction(s, gameData), gameData);
    checkInvariants(s);
    if (++n > 100_000) throw new Error('Game did not end');
  }
  totalActions += n;
  battles += s.nextBattleId - 1;
  const w = s.winner!;
  wins[`${w.clan} (${w.type})`] = (wins[`${w.clan} (${w.type})`] ?? 0) + 1;
  for (const l of s.log) {
    if (/^(Attacker|Defender) reveals /.test(l.text)) count('tactics played');
    else if (/ develops /.test(l.text)) count('upgrades developed');
    else if (/ from the market for /.test(l.text)) count('market cards bought');
    else if (/ reveals .*:/.test(l.text)) count('agendas completed');
    else if (/ form an alliance/.test(l.text)) count('alliances formed');
    else if (/ betrays /.test(l.text)) count('betrayals');
    else if (/^Event: (?!Calm)/.test(l.text)) count('events (not Calm)');
  }
  const end = `Era ${s.era}, Year ${s.year}`;
  ends[end] = (ends[end] ?? 0) + 1;
}
console.log(`${games} games, ${clans} clans: avg ${(totalActions / games).toFixed(0)} actions and ${(battles / games).toFixed(1)} battles per game`);
console.table(wins);
console.table(ends);
console.table(Object.fromEntries(Object.entries(cardStats).map(([k, v]) => [k, +(v / games).toFixed(1)])));
