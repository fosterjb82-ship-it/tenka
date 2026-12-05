import { useEffect, useMemo, useState } from 'react';
import { activeClan, defaultData as data, type Battle, type GameState, type UnitCounts } from '../engine';
import { Board, type Highlight } from './Board';
import { countUnits, marchTargets, navalTargets, placeName, seaMarchTargets, type Target } from './logic';
import type { Region } from './mask';
import { HandPanel, MarketPanel } from './Cards';
import { AttackConfirm, BattleReport, DecisionModal, EndScreen } from './Modals';
import { ClanName, ClanPanel, ClansTable, EconomyButtons, fortifyButton, Log, MusterPanel, TopBar, UnitPicker } from './Panels';
import { AudioControls, useGameAudio } from './audio/AudioControls';
import { download, humanClan, parseSave, serializeSave, useGame } from './useGame';

type Mode = 'march' | 'sea';

export function GameScreen({ initial, onMenu }: { initial: GameState; onMenu: () => void }) {
  const { game, apply, error, setError, aiDelay, setAiDelay, paused, setPaused, load } = useGame(initial);
  const me = humanClan(game);
  const active = activeClan(game);
  const myDecision = game.pending[0] && game.pending[0].clan === me ? game.pending[0] : null;
  const myTurn = !!me && game.step === 'actions' && !game.pending.length && active === me;

  const [selected, setSelected] = useState<Region | null>(null);
  const [picked, setPicked] = useState<UnitCounts>({});
  const [ships, setShips] = useState(0);
  const [mode, setMode] = useState<Mode>('march');
  const [confirm, setConfirm] = useState<Target | null>(null);
  const [report, setReport] = useState<Battle | null>(null);
  const [seenBattle, setSeenBattle] = useState(game.lastBattle?.id ?? 0);
  useGameAudio(game, me, !!confirm?.battle);

  // Show a report for each finished battle the human took part in.
  useEffect(() => {
    const b = game.lastBattle;
    if (!b || b.id <= seenBattle) return;
    setSeenBattle(b.id);
    if (me && (b.attacker === me || b.defender === me || b.supporters.some((s) => s.clan === me))) setReport(b);
  }, [game.lastBattle, seenBattle, me]);

  const readyHere = selected?.kind === 'province' && me ? game.provinces[selected.id]?.forces[me]?.ready ?? {} : {};
  const shipsHere = selected?.kind === 'sea' && me ? game.seaZones[selected.id]?.forces[me]?.ready.ship ?? 0 : 0;

  function select(r: Region | null) {
    setSelected(r);
    setMode('march');
    if (r?.kind === 'province' && me) setPicked({ ...(game.provinces[r.id]?.forces[me]?.ready ?? {}) });
    else setPicked({});
    setShips(r?.kind === 'sea' && me ? game.seaZones[r.id]?.forces[me]?.ready.ship ?? 0 : 0);
  }

  // Keep the selection valid as the board changes.
  useEffect(() => {
    if (!selected || !me) return;
    if (selected.kind === 'province') {
      const ready = game.provinces[selected.id]?.forces[me]?.ready ?? {};
      setPicked((p) => Object.fromEntries(Object.entries(p).map(([t, n]) => [t, Math.min(n ?? 0, ready[t as keyof UnitCounts] ?? 0)])));
    } else {
      setShips((n) => Math.min(n, game.seaZones[selected.id]?.forces[me]?.ready.ship ?? 0));
    }
  }, [game, selected, me]);

  const targets: Target[] = useMemo(() => {
    if (!myTurn || !selected || !me) return [];
    if (selected.kind === 'sea') return navalTargets(game, data, me, selected.id, ships);
    return mode === 'sea' ? seaMarchTargets(game, data, me, selected.id, picked) : marchTargets(game, data, me, selected.id, picked);
  }, [game, myTurn, selected, me, mode, picked, ships]);

  const highlights = useMemo(() => {
    const h = new Map<string, Highlight>();
    if (myDecision?.type === 'retreat') for (const o of myDecision.options) h.set(o, 'option');
    if (selected) h.set(selected.id, 'selected');
    for (const t of targets) h.set(t.to, t.battle ? 'attack' : 'move');
    if (game.battle) h.set(game.battle.location, 'attack');
    return h;
  }, [selected, targets, myDecision, game.battle]);

  function onRegionClick(r: Region) {
    if (myDecision?.type === 'retreat' && myDecision.options.includes(r.id)) {
      apply({ type: 'retreat', clan: myDecision.clan, to: r.id });
      return;
    }
    const t = targets.find((x) => x.to === r.id);
    if (t) {
      if (t.battle) setConfirm(t);
      else if (apply(t.action)) select(null);
      return;
    }
    if (selected?.id === r.id) select(null);
    else select(r);
  }

  const exportLog = () =>
    download(`tenka-log-seed${game.seed}.txt`, game.log.map((l) => `Y${l.year} ${l.season} (Era ${l.era}): ${l.text}`).join('\n'), 'text/plain');

  const coastal = selected?.kind === 'province' && (data.provinceById[selected.id]?.seaZones.length ?? 0) > 0;
  const myCastle = selected?.kind === 'province' && game.provinces[selected.id]?.controller === me && data.provinceById[selected.id]?.castle;

  return (
    <div className="game">
      <div className="board-col">
        <Board game={game} data={data} highlights={highlights} onRegionClick={onRegionClick} />
      </div>
      <div className="side-col">
        <TopBar game={game} data={data} />
        {me && <ClanPanel game={game} data={data} clan={me} />}

        <section className="panel actions">
          {game.step === 'gameOver' ? (
            <div>The game is over.</div>
          ) : myTurn ? (
            <>
              <h3>Your action</h3>
              {!selected && <p className="small">Click a province with your units to march, a sea zone with your ships to sail, or one of your castles to muster. Or rest or sell rice below.</p>}
              {selected && (
                <div className="subpanel">
                  <div className="selection-title">
                    <strong>{placeName(data, selected.id)}</strong>
                    <button className="link" onClick={() => select(null)}>clear</button>
                  </div>
                  {selected.kind === 'province' && countUnits(readyHere) > 0 && (
                    <>
                      <UnitPicker data={data} max={readyHere} value={picked} onChange={setPicked} game={game} clan={me ?? undefined} />
                      <div className="mode">
                        <button className={mode === 'march' ? 'on' : ''} onClick={() => setMode('march')}>March</button>
                        {coastal && <button className={mode === 'sea' ? 'on' : ''} disabled={game.mods.season.noSea} title={game.mods.season.noSea ? 'No Sea March this season (Typhoon)' : ''} onClick={() => setMode('sea')}>Sea March</button>}
                      </div>
                      <p className="small muted">{targets.length ? `Click a highlighted ${mode === 'sea' ? 'landing ' : ''}province (red = battle).` : countUnits(picked) ? `No ${mode === 'sea' ? 'Sea March' : 'March'} targets for this selection.` : 'Choose units to move.'}</p>
                    </>
                  )}
                  {selected.kind === 'sea' && shipsHere > 0 && (
                    <>
                      <UnitPicker data={data} max={{ ship: shipsHere }} value={{ ship: ships }} onChange={(v) => setShips(v.ship ?? 0)} game={game} clan={me ?? undefined} />
                      <p className="small muted">{targets.length ? 'Click a highlighted sea zone (red = naval battle).' : 'Choose ships to move.'}</p>
                    </>
                  )}
                  {selected.kind === 'province' && countUnits(readyHere) === 0 && !myCastle && <p className="small muted">You have no ready units here.</p>}
                  {selected.kind === 'sea' && shipsHere === 0 && <p className="small muted">You have no ready ships here.</p>}
                </div>
              )}
              {myCastle && selected && (
                <>
                  <MusterPanel game={game} data={data} clan={me!} province={selected.id} apply={apply} />
                  <div className="subpanel">{fortifyButton(game, data, me!, selected.id, apply)}</div>
                </>
              )}
              <EconomyButtons game={game} data={data} clan={me!} apply={apply} />
            </>
          ) : (
            <div className="waiting">
              {myDecision ? 'A decision is waiting for you.' : active ? <>Waiting for <ClanName data={data} clan={active} />…</> : '…'}
            </div>
          )}
          {error && <div className="error" onClick={() => setError(null)}>{error}</div>}
          <div className="ai-controls small">
            AI speed{' '}
            <select value={aiDelay} onChange={(e) => setAiDelay(Number(e.target.value))}>
              <option value={1200}>slow</option>
              <option value={500}>normal</option>
              <option value={150}>fast</option>
              <option value={0}>instant</option>
            </select>{' '}
            <button onClick={() => setPaused(!paused)}>{paused ? 'Resume AI' : 'Pause AI'}</button>
          </div>
          <AudioControls />
        </section>

        {me && <HandPanel game={game} data={data} clan={me} myTurn={myTurn} apply={apply} />}
        <MarketPanel game={game} data={data} clan={me} myTurn={myTurn} apply={apply} />
        <ClansTable game={game} data={data} me={me} myTurn={myTurn} apply={apply} />
        <Log game={game} />
        <section className="panel footer small">
          <button onClick={() => download(`tenka-save-y${game.year}.json`, serializeSave(game))}>Save to file</button>
          <label className="button">
            Load file
            <input type="file" accept=".json,application/json" hidden onChange={async (e) => {
              const f = e.target.files?.[0];
              if (!f) return;
              try {
                load(parseSave(await f.text()));
                select(null);
              } catch (err) {
                setError(String((err as Error).message));
              }
              e.target.value = '';
            }} />
          </label>
          <button onClick={exportLog}>Export log</button>
          <button onClick={onMenu}>Main menu</button>
          <span className="muted">Seed {game.seed} · autosaved</span>
        </section>
      </div>

      {myDecision && !report && <DecisionModal key={`${game.log.length}-${game.pending.length}-${myDecision.type}`} game={game} data={data} decision={myDecision} apply={apply} />}
      {confirm && (
        <AttackConfirm game={game} data={data} target={confirm} onCancel={() => setConfirm(null)}
          onConfirm={() => { const ok = apply(confirm.action); setConfirm(null); if (ok) select(null); }} />
      )}
      {report && <BattleReport game={game} data={data} b={report} onClose={() => setReport(null)} />}
      {game.step === 'gameOver' && !report && <EndScreen game={game} data={data} onExportLog={exportLog} onMenu={onMenu} />}
    </div>
  );
}
