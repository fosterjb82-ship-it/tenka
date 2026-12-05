import { useState } from 'react';
import { createGame, defaultData as data, type ClanId, type Difficulty, type GameState } from '../engine';
import { rgb } from './logic';
import { AudioControls } from './audio/AudioControls';
import { parseSave, readAutosave } from './useGame';

/** Opponents: the clans after yours in seat order. */
export function opponents(clan: ClanId, count: number): ClanId[] {
  const seats = data.seatOrder;
  const i = seats.indexOf(clan);
  return Array.from({ length: seats.length - 1 }, (_, k) => seats[(i + 1 + k) % seats.length] as ClanId).slice(0, count);
}

export function Menu({ onStart }: { onStart: (g: GameState) => void }) {
  const [clan, setClan] = useState<ClanId>('oda');
  const [ai, setAi] = useState(5);
  const [difficulty, setDifficulty] = useState<Difficulty>('normal');
  const [seed, setSeed] = useState(() => Math.floor(Math.random() * 1_000_000));
  const [error, setError] = useState<string | null>(null);
  const autosave = readAutosave();

  function start() {
    const players = [
      { clan, controller: 'human' as const },
      ...opponents(clan, ai).map((c) => ({ clan: c, controller: 'ai' as const, difficulty })),
    ];
    onStart(createGame({ seed, players }));
  }

  return (
    <div className="menu">
      <div className="menu-card">
        <div className="title"><span className="seal">天下</span><h1>Tenka</h1></div>
        <p className="muted">Sengoku Japan · playable demo (cards, events, alliances and AI opponents)</p>

        <h2>New game</h2>
        <div className="clan-grid">
          {data.seatOrder.map((c) => (
            <button key={c} className={`clan-choice ${clan === c ? 'on' : ''}`} style={{ borderColor: rgb(data.clans[c].color) }} onClick={() => setClan(c)}>
              <span className="swatch big" style={{ background: rgb(data.clans[c].color) }} />
              <strong>{data.clans[c].name}</strong>
              <span className="small">Home: {data.provinceById[data.clans[c].home]?.name}</span>
              <span className="small muted">{data.clans[c].passiveText}</span>
            </button>
          ))}
        </div>
        <div className="form-row">
          <label>AI opponents{' '}
            <select value={ai} onChange={(e) => setAi(Number(e.target.value))}>
              {[1, 2, 3, 4, 5].map((n) => <option key={n} value={n}>{n}</option>)}
            </select>
          </label>
          <span className="small muted">{opponents(clan, ai).map((c) => data.clans[c].name).join(', ')}</span>
        </div>
        <div className="form-row">
          <label>Difficulty{' '}
            <select value={difficulty} onChange={(e) => setDifficulty(e.target.value as Difficulty)}>
              <option value="easy">Easy (AI income ×0.75)</option>
              <option value="normal">Normal</option>
              <option value="hard">Hard (AI income ×1.25)</option>
            </select>
          </label>
          <label>Seed <input type="number" value={seed} onChange={(e) => setSeed(Math.floor(Number(e.target.value) || 0))} /></label>
        </div>
        <button className="primary big-button" onClick={start}>Begin</button>

        <h2>Continue</h2>
        <div className="form-row">
          <button disabled={!autosave} onClick={() => autosave && onStart(autosave)}>
            {autosave ? `Continue: Year ${autosave.year}, Era ${autosave.era}${autosave.step === 'gameOver' ? ' (finished)' : ''}` : 'No saved game'}
          </button>
          <label className="button">
            Load from file
            <input type="file" accept=".json,application/json" hidden onChange={async (e) => {
              const f = e.target.files?.[0];
              if (!f) return;
              try {
                onStart(parseSave(await f.text()));
              } catch (err) {
                setError((err as Error).message);
              }
            }} />
          </label>
        </div>
        {error && <div className="error">{error}</div>}
        <div className="menu-audio"><AudioControls /></div>
      </div>
    </div>
  );
}
