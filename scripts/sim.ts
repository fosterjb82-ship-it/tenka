// Headless simulation: AI-only games with every system on. Checks board and
// card invariants after every action, then prints the spec's simulation report
// (section 15): win rate by clan, win type, game length, eras, battles, most-
// picked cards, and a flag for any clan winning over 25% of 6-clan games.
//
//   npm run sim -- [games=20] [clans=6] [seed=1] [--difficulty=normal] [--neutral-turmoil] [--quiet]
//
// --difficulty takes a list (e.g. easy,hard): seats get them in turn, rotated
// one seat each game, and the report adds win rate by difficulty.
import { aiAction, PROFILES } from '../src/ai/ai';
import {
  applyAction,
  clanState,
  clanUnitTotals,
  createGame,
  defaultData as data,
  ownersAt,
  UNIT_TYPES,
  withRules,
  type Difficulty,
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

// Tuning hook: AI_PROFILES='{"hard":{"attackOdds":0.65}}' overrides profile fields.
for (const [lvl, over] of Object.entries(JSON.parse(process.env.AI_PROFILES ?? '{}'))) Object.assign(PROFILES[lvl as Difficulty], over);

const args = process.argv.slice(2);
const flag = (name: string) => args.find((a) => a.startsWith(`--${name}`));
const [games = 20, clans = 6, seed0 = 1] = args.filter((a) => !a.startsWith('--')).map(Number);
const levels = (flag('difficulty')?.split('=')[1] ?? 'normal').split(',') as Difficulty[];
const difficulty = levels.join('/');
const levelOf = (seat: number, game: number) => levels[(seat + game) % levels.length] as Difficulty;
const byLevel: Record<string, number> = {};
const gameData = flag('neutral-turmoil') ? withRules(data, (r) => void (r.turmoil.neutralCastleCounts = true)) : data;
const seats = data.seatOrder.slice(0, clans);

const wins: Record<string, number> = Object.fromEntries(seats.map((c) => [c, 0]));
const winTypes: Record<string, number> = {};
const picks: Record<string, number> = {};
const played: Record<string, number> = {};
let years = 0;
let eras = 0;
let battles = 0;
let actions = 0;
let worst = 0;
const started = Date.now();

for (let g = 0; g < games; g++) {
  let s = createGame({ seed: seed0 + g, players: seats.map((clan, i) => ({ clan, controller: 'ai' as const, difficulty: levelOf(i, g) })) }, gameData);
  let n = 0;
  while (s.step !== 'gameOver') {
    const t0 = Date.now();
    const a = aiAction(s, gameData);
    worst = Math.max(worst, Date.now() - t0);
    if (a.type === 'draftPick') picks[data.cards[a.card]?.name ?? a.card] = (picks[data.cards[a.card]?.name ?? a.card] ?? 0) + 1;
    s = applyAction(s, a, gameData);
    checkInvariants(s);
    if (++n > 100_000) throw new Error('Game did not end');
  }
  actions += n;
  battles += s.nextBattleId - 1;
  years += s.year - 1 + (s.seasonIndex + 1) / 4;
  eras += s.era;
  const w = s.winner!;
  wins[w.clan] = (wins[w.clan] ?? 0) + 1;
  const lvl = levelOf(seats.indexOf(w.clan), g);
  byLevel[lvl] = (byLevel[lvl] ?? 0) + 1;
  winTypes[w.type] = (winTypes[w.type] ?? 0) + 1;
  for (const l of s.log) {
    const m = /^(?:Attacker|Defender) reveals ([^:]+):/.exec(l.text) ?? / develops ([^:]+) for/.exec(l.text);
    if (m) played[m[1]!] = (played[m[1]!] ?? 0) + 1;
  }
  if (!flag('quiet')) process.stdout.write(`game ${g + 1}/${games}: ${w.clan} (${w.type}), Year ${s.year}, Era ${s.era}\n`);
}

const pct = (n: number) => `${((100 * n) / games).toFixed(0)}%`;
const top = (o: Record<string, number>) => Object.fromEntries(Object.entries(o).sort((a, b) => b[1] - a[1]).slice(0, 10));
console.log(`\n${games} games, ${clans} clans, ${difficulty} AI, seeds ${seed0}–${seed0 + games - 1} (${((Date.now() - started) / 1000).toFixed(1)}s, slowest AI move ${worst} ms)`);
console.log(`Average length ${(years / games).toFixed(2)} years, ${(eras / games).toFixed(2)} eras, ${(battles / games).toFixed(1)} battles, ${(actions / games).toFixed(0)} actions per game`);
console.log('\nWin rate by clan');
console.table(Object.fromEntries(Object.entries(wins).map(([c, n]) => [data.clans[c as keyof typeof data.clans].name, pct(n)])));
if (levels.length > 1) {
  console.log('Win rate by difficulty');
  console.table(Object.fromEntries([...new Set(levels)].map((l) => [l, pct(byLevel[l] ?? 0)])));
}
console.log('Win type');
console.table(Object.fromEntries(Object.entries(winTypes).map(([t, n]) => [t, pct(n)])));
console.log('Most-picked cards in the draft');
console.table(top(picks));
console.log('Most-played tactics and upgrades');
console.table(top(played));
if (clans === 6) {
  const over = Object.entries(wins).filter(([, n]) => n / games > 0.25);
  console.log(over.length ? `FLAG: ${over.map(([c, n]) => `${data.clans[c as keyof typeof data.clans].name} wins ${pct(n)}`).join(', ')} of 6-clan games (over 25%)` : 'No clan wins more than 25% of 6-clan games.');
}
