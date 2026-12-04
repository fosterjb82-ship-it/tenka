// Placeholder shell for M1: shows the board and a fresh game's starting state.
// The playable board UI arrives in M4.
import { useMemo } from 'react';
import { createGame, defaultData, harvestIncome, upkeepBill, type ClanId } from '../engine';

const SEED = 1;

export function App() {
  const game = useMemo(
    () =>
      createGame({
        seed: SEED,
        players: defaultData.seatOrder.map((clan, i) => ({
          clan,
          controller: i === 0 ? 'human' : 'ai',
          difficulty: 'normal',
        })),
      }),
    [],
  );
  const { board } = defaultData.map;

  return (
    <div style={{ display: 'flex', gap: 16, padding: 16, fontFamily: 'system-ui, sans-serif' }}>
      <svg viewBox={`0 0 ${board.width} ${board.height}`} style={{ height: '95vh' }}>
        <image href={`/${board.image}`} width={board.width} height={board.height} />
        {defaultData.map.provinces.map((p) => {
          const c = game.provinces[p.id]?.controller;
          if (!c || c === 'neutral') return null;
          const [r, g, b] = defaultData.clans[c].color;
          return <circle key={p.id} cx={p.anchor[0]} cy={p.anchor[1] + 34} r={10} fill={`rgb(${r},${g},${b})`} stroke="#fff" strokeWidth={2} />;
        })}
      </svg>
      <div>
        <h1>Tenka — engine preview (M1)</h1>
        <p>
          Year {game.year}, {game.order.length ? 'Spring' : ''}, Era {game.era}. Turmoil {game.turmoil}. Turn order:{' '}
          {game.order.map((c) => defaultData.clans[c].name).join(', ')}
        </p>
        <table>
          <thead>
            <tr><th>Clan</th><th>Rice</th><th>Money</th><th>Harvest</th><th>Upkeep</th></tr>
          </thead>
          <tbody>
            {game.seats.map((id: ClanId) => {
              const c = game.clans[id]!;
              const h = harvestIncome(game, id, defaultData);
              const u = upkeepBill(game, id, defaultData);
              return (
                <tr key={id}>
                  <td>{defaultData.clans[id].name}</td>
                  <td>{c.rice}</td>
                  <td>{c.money}</td>
                  <td>+{h.rice}r +{h.money}m</td>
                  <td>−{u.rice}r −{u.money}m</td>
                </tr>
              );
            })}
          </tbody>
        </table>
        <h2>Log</h2>
        <ul>{game.log.map((l, i) => <li key={i}>{l.text}</li>)}</ul>
      </div>
    </div>
  );
}
