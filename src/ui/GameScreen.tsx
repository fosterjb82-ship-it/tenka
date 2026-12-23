import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { activeClan, defaultData as data, type Action, type Battle, type GameState, type UnitCounts } from '../engine';
import { Board, type Highlight, type MapArrow } from './Board';
import { reportSince } from './chronicle';
import { SinceReport, TurnBanner } from './Report';
import { PlaceTile } from './PlaceTile';
import { countUnits, fightsAt, marchGo, marchLegs, rgb, marchTargets, navalTargets, seaMarchTargets, unitsLeft, type Target } from './logic';
import type { Region } from './mask';
import { HandPanel, MarketPanel, SeasonCardModal } from './Cards';
import { AttackConfirm, BattleReport, BattleResult, DecisionModal, EndScreen } from './Modals';
import { ClanName, ClanPanel, ClansTable, Log, TopBar } from './Panels';
import { ActionPanel, MAP_ACTIONS, type Wizard } from './ActionPanel';
import { landHere, shipsIn, turnActions } from './turn';
import { AudioControls, useGameAudio } from './audio/AudioControls';
import { download, humanClan, parseSave, serializeSave, underway, useGame } from './useGame';
import { ChronicleModal } from './Chronicle';

const WATCH_KEY = 'tenka.watch';
const WATCH_DELAY = 1600;
function readWatch(): boolean {
  try { return localStorage.getItem(WATCH_KEY) !== 'off'; } catch { return true; }
}

export function GameScreen({ initial, onMenu }: { initial: GameState; onMenu: () => void }) {
  const { game, apply, error, setError, aiDelay, setAiDelay, paused, setPaused, load, lastMove, myBattle, holds, release, addHold } = useGame(initial);
  const hold = holds[0] ?? null;
  const me = humanClan(game);
  const active = activeClan(game);
  const myDecision = game.pending[0] && game.pending[0].clan === me ? game.pending[0] : null;
  const myTurn = !!me && game.step === 'actions' && !game.pending.length && active === me;

  const [wizard, setWizard] = useState<Wizard | null>(null);
  const [picked, setPicked] = useState<UnitCounts>({});
  const [ships, setShips] = useState(0);
  const [confirm, setConfirm] = useState<Target | null>(null);
  const [report, setReport] = useState<Battle | null>(null);
  const [seenBattle, setSeenBattle] = useState(game.lastBattle?.id ?? 0);
  useGameAudio(game, me, !!confirm?.battle);
  const closeReport = useCallback(() => setReport(null), []);

  // Watching other players: their turns play slowly with each move drawn on the map.
  // Off: they play instantly and the report below sums up what happened.
  const [watch, setWatchState] = useState(() => readWatch());
  const setWatch = (on: boolean) => {
    setWatchState(on);
    setAiDelay(on ? WATCH_DELAY : 0);
    try { localStorage.setItem(WATCH_KEY, on ? 'on' : 'off'); } catch { /* storage unavailable */ }
  };
  useEffect(() => setAiDelay(readWatch() ? WATCH_DELAY : 0), [setAiDelay]);

  // The report covers everything since your last turn ended.
  const [reportFrom, setReportFrom] = useState(game.log.length);
  const wasMyTurn = useRef(myTurn);
  useEffect(() => {
    if (wasMyTurn.current && !myTurn) setReportFrom(game.log.length);
    wasMyTurn.current = myTurn;
  }, [myTurn, game.log.length]);
  const sinceItems = useMemo(() => (myTurn ? reportSince(game, data, reportFrom, me) : []), [myTurn, game, reportFrom, me]);
  const [focus, setFocus] = useState<string | null>(null);
  const [tile, setTile] = useState<string | null>(null);
  const closeTile = useCallback(() => setTile(null), []);
  useEffect(() => { if (wizard) setTile(null); }, [wizard]);

  // The last move another clan made, drawn as an arrow while watching.
  const arrows: MapArrow[] = useMemo(() => {
    if (!watch || !lastMove || lastMove.clan === me || wizard) return [];
    const a = lastMove.action;
    const color = rgb(data.clans[lastMove.clan].color);
    if (a.type === 'march') return marchLegs(a).map((l) => ({ from: a.from, to: l.to, color }));
    if (a.type === 'seaMarch' || a.type === 'navalMove') return [{ from: a.from, to: a.to, color }];
    return [];
  }, [watch, lastMove, me, wizard]);

  // Show a report for each finished battle the human took part in.
  useEffect(() => {
    if (myBattle && myBattle.id > seenBattle) {
      setSeenBattle(myBattle.id);
      setReport(myBattle);
    }
  }, [myBattle, seenBattle]);

  // What you can do this turn (recomputed when the game changes).
  const actions = useMemo(() => (myTurn && me ? turnActions(game, data, me) : []), [game, myTurn, me]);
  // Leave the wizard when it's no longer your turn or its start became invalid.
  useEffect(() => {
    if (!myTurn) setWizard(null);
  }, [myTurn]);
  useEffect(() => {
    if (!wizard || !me) return;
    const info = actions.find((a) => a.kind === wizard.kind);
    if (!info || info.blocked) return setWizard(null);
    if (wizard.from && MAP_ACTIONS.includes(wizard.kind) && !info.options.includes(wizard.from)) setWizard(null);
  }, [actions, wizard, me]);
  // Escape cancels the action being set up.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setWizard(null);
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const targets: Target[] = useMemo(() => {
    if (!myTurn || !me || !wizard?.from || wizard.step < 1) return [];
    if (wizard.kind === 'sail') return navalTargets(game, data, me, wizard.from, ships);
    if (wizard.kind === 'seaMarch') return seaMarchTargets(game, data, me, wizard.from, picked);
    if (wizard.kind === 'march') return marchTargets(game, data, me, wizard.from, picked, wizard.legs);
    return [];
  }, [game, myTurn, me, wizard, picked, ships]);

  /** Plays your turn's action; on success the wizard closes. */
  const act = (a: Action) => {
    const ok = apply(a);
    if (ok) setWizard(null);
    return ok;
  };
  /** Plays a move, asking first if it starts a battle. */
  const go = (t: Target) => {
    if (t.battle) setConfirm(t);
    else act(t.action);
  };
  const onTarget = (t: Target) => {
    // A Move may split the army: while units stay behind, review the plan before marching.
    if (wizard?.kind === 'march' && wizard.from && me) {
      const legs = marchLegs(t.action);
      if (countUnits(unitsLeft(landHere(game, me, wizard.from), legs)) > 0) return setWizard({ ...wizard, step: 3, legs });
      return go(marchGo(game, t.action));
    }
    go(t);
  };
  const start = (kind: Wizard['kind'], from: string) => {
    if (!me) return;
    if (kind === 'sail') setShips(shipsIn(game, me, from));
    else setPicked(landHere(game, me, from));
    setWizard({ kind, from, step: 1 });
  };

  const highlights = useMemo(() => {
    const h = new Map<string, Highlight>();
    if (myDecision?.type === 'retreat') for (const o of myDecision.options) h.set(o, 'option');
    const info = wizard && actions.find((a) => a.kind === wizard.kind);
    if (wizard && info && wizard.step === 0) for (const o of info.options) if (data.provinceById[o] || data.seaZoneById[o]) h.set(o, 'option');
    if (wizard?.from) h.set(wizard.from, 'selected');
    if (wizard?.step === 2) for (const t of targets) h.set(t.to, t.battle ? 'attack' : 'move');
    if (wizard?.kind === 'march' && me) for (const l of wizard.legs ?? []) h.set(l.to, fightsAt(game, me, l.to) ? 'attack' : 'move');
    if (watch && lastMove && lastMove.clan !== me && !wizard) {
      const a = lastMove.action;
      if (a.type === 'muster' || a.type === 'fortify') h.set(a.province, 'watch');
      else if ('from' in a && !h.has(a.from)) h.set(a.from, 'watch');
    }
    if (focus) h.set(focus, 'watch');
    if (tile && !wizard) h.set(tile, 'selected');
    if (game.battle) h.set(game.battle.location, 'attack');
    if (hold?.kind === 'battle') h.set(hold.battle.location, 'attack');
    return h;
  }, [wizard, actions, targets, myDecision, game.battle, game, me, watch, lastMove, focus, tile, hold]);

  function onRegionClick(r: Region) {
    if (myDecision?.type === 'retreat' && myDecision.options.includes(r.id)) {
      apply({ type: 'retreat', clan: myDecision.clan, to: r.id });
      return;
    }
    if (!myTurn || !me) return;
    // Destination step: a highlighted target plays the move.
    if (wizard?.step === 2) {
      const tg = targets.find((x) => x.to === r.id);
      if (tg) return onTarget(tg);
    }
    // Choosing where an action starts (or switching to another start of the same action).
    const info = wizard && actions.find((a) => a.kind === wizard.kind);
    if (wizard && info && info.options.includes(r.id) && (wizard.step === 0 || MAP_ACTIONS.includes(wizard.kind) || wizard.kind === 'muster' || wizard.kind === 'fortify')) {
      if (wizard.kind === 'muster' || wizard.kind === 'fortify') return setWizard({ ...wizard, from: r.id, step: 1 });
      return start(wizard.kind, r.id);
    }
    if (wizard) return;
    // No action under way: show the place's tile (with the actions that start there).
    setTile(r.id);
  }

  /** Starts an action at a place, from its tile. */
  const startAt = (kind: Wizard['kind'], place: string) => {
    setTile(null);
    if (kind === 'muster' || kind === 'fortify') setWizard({ kind, from: place, step: 1 });
    else start(kind, place);
  };

  const exportLog = () =>
    download(`tenka-log-seed${game.seed}.txt`, game.log.map((l) => `Y${l.year} ${l.season} (Era ${l.era}): ${l.text}`).join('\n'), 'text/plain');

  return (
    <div className="game-wrap">
    <TurnBanner game={game} data={data} me={me} watch={watch} setWatch={setWatch} />
    <div className="game">
      <div className="board-col">
        <Board game={game} data={data} highlights={highlights} onRegionClick={onRegionClick} arrows={arrows} />
        {tile && <PlaceTile game={game} data={data} id={tile} actions={actions} onStart={startAt} onClose={closeTile} />}
      </div>
      <div className="side-col">
        <TopBar game={game} data={data} />
        {me && <ClanPanel game={game} data={data} clan={me} />}

        <section className="panel actions">
          {game.step === 'gameOver' ? (
            <div>The game is over.</div>
          ) : myTurn && me ? (
            <>
            {!wizard && <SinceReport data={data} items={sinceItems} onFocus={setFocus} />}
            <ActionPanel game={game} data={data} me={me} actions={actions} wizard={wizard} setWizard={setWizard}
              picked={picked} setPicked={setPicked} ships={ships} setShips={setShips} targets={targets} act={act} apply={apply} onTarget={onTarget} go={go} />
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
              <option value={2600}>slow</option>
              <option value={1600}>watching</option>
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
                const g = parseSave(await f.text());
                load(g);
                if (underway(g)) addHold({ kind: 'story', title: 'The story so far' });
                setWizard(null);
              } catch (err) {
                setError(String((err as Error).message));
              }
              e.target.value = '';
            }} />
          </label>
          <button onClick={() => addHold({ kind: 'story', title: game.step === 'gameOver' ? 'The chronicle of this war' : 'The story so far' })}>📜 Chronicle</button>
          <button onClick={exportLog}>Export log</button>
          <button onClick={onMenu}>Main menu</button>
          <span className="muted">Seed {game.seed} · autosaved</span>
        </section>
      </div>

      {hold?.kind === 'battle' && <BattleResult game={game} data={data} b={hold.battle} onContinue={release} />}
      {hold?.kind === 'story' && <ChronicleModal game={game} data={data} me={me} title={hold.title} onClose={release} />}
      {hold?.kind === 'event' && <SeasonCardModal data={data} id={hold.event} season={hold.season} year={hold.year} onContinue={release} />}
      {myDecision && !hold && <DecisionModal key={`${game.log.length}-${game.pending.length}-${myDecision.type}`} game={game} data={data} decision={myDecision} apply={apply} />}
      {confirm && (
        <AttackConfirm game={game} data={data} target={confirm} onCancel={() => setConfirm(null)}
          onConfirm={() => { act(confirm.action); setConfirm(null); }} />
      )}
      {report && <BattleReport game={game} data={data} b={report} onClose={closeReport} />}
      {game.step === 'gameOver' && !hold && <EndScreen game={game} data={data} onExportLog={exportLog} onMenu={onMenu} onChronicle={() => addHold({ kind: 'story', title: 'The chronicle of this war' })} />}
    </div>
    </div>
  );
}
