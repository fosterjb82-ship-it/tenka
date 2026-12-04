// Headless smoke simulation for M1: plays whole games with a placeholder bot
// (muster cheap units at home when it can afford upkeep, otherwise rest).
// The real AI and balance report arrive in M5.
//
//   npm run sim -- [games=20] [clans=6] [seed=1]
import {
  activeClan,
  applyAction,
  clanState,
  createGame,
  defaultData as data,
  defaultDisband,
  poolRemaining,
  upkeepBill,
  type Action,
  type ClanId,
  type GameState,
} from '../src/engine';

function botAction(s: GameState): Action {
  const clan = activeClan(s) as ClanId;
  const d = s.pending[0];
  if (d?.type === 'kyotoFirst') return { type: 'kyotoFirst', clan, goFirst: true };
  if (d?.type === 'disband') return { type: 'disband', clan, removals: defaultDisband(s, data, clan) };

  const c = clanState(s, clan);
  const home = data.clans[clan].home;
  const bill = upkeepBill(s, clan, data);
  if (s.provinces[home]?.controller === clan && poolRemaining(s, clan, data).ashigaru > 0 && c.rice >= bill.rice + 3) {
    return { type: 'muster', clan, province: home, units: { ashigaru: 1 } };
  }
  return { type: 'rest', clan };
}

const [games = 20, clans = 6, seed0 = 1] = process.argv.slice(2).map(Number);
const wins: Record<string, number> = {};
let totalActions = 0;
for (let g = 0; g < games; g++) {
  let s = createGame({
    seed: seed0 + g,
    players: data.seatOrder.slice(0, clans).map((clan) => ({ clan, controller: 'ai' as const, difficulty: 'normal' as const })),
  });
  let n = 0;
  while (s.step !== 'gameOver') {
    s = applyAction(s, botAction(s));
    if (++n > 100_000) throw new Error('Game did not end');
  }
  totalActions += n;
  const w = s.winner!;
  wins[`${w.clan} (${w.type})`] = (wins[`${w.clan} (${w.type})`] ?? 0) + 1;
}
console.log(`${games} games, ${clans} clans, avg ${(totalActions / games).toFixed(0)} actions/game`);
console.table(wins);
