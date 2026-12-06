import { useEffect, useMemo, useState } from 'react';
import { activeClan, defaultData as data, type Action, type Battle, type GameState, type UnitCounts } from '../engine';
import { Board, type Highlight } from './Board';
import { countUnits, fightsAt, marchGo, marchLegs, marchTargets, navalTargets, seaMarchTargets, unitsLeft, type Target } from './logic';
import type { Region } from './mask';
import { HandPanel, MarketPanel } from './Cards';
import { AttackConfirm, BattleReport, DecisionModal, EndScreen } from './Modals';
import { ClanName, ClanPanel, ClansTable, Log, TopBar } from './Panels';
import { ActionPanel, MAP_ACTIONS, type Wizard } from './ActionPanel';
import { landHere, shipsIn, turnActions } from './turn';
import { AudioControls, useGameAudio } from './audio/AudioControls';
import { download, humanClan, parseSave, serializeSave, useGame } from './useGame';

export function GameScreen({ initial, onMenu }: { initial: GameState; onMenu: () => void }) {
  const { game, apply, error, setError, aiDelay, setAiDelay, paused, setPaused, load } = useGame(initial);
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

  // Show a report for each finished battle the human took part in.
  useEffect(() => {
    const b = game.lastBattle;
    if (!b || b.id <= seenBattle) return;
    setSeenBattle(b.id);
    if (me && (b.attacker === me || b.defender === me || b.supporters.some((s) => s.clan === me))) setReport(b);
  }, [game.lastBattle, seenBattle, me]);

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
    if (game.battle) h.set(game.battle.location, 'attack');
    return h;
  }, [wizard, actions, targets, myDecision, game.battle, game, me]);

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
    // Shortcuts with no action chosen: your army → Move (or Sea March), your ships → Sail, your castle → Muster.
    const can = (k: Wizard['kind']) => actions.find((a) => a.kind === k)?.options.includes(r.id);
    if (can('march')) start('march', r.id);
    else if (can('seaMarch')) start('seaMarch', r.id);
    else if (can('sail')) start('sail', r.id);
    else if (can('muster')) setWizard({ kind: 'muster', from: r.id, step: 1 });
  }

  const exportLog = () =>
    download(`tenka-log-seed${game.seed}.txt`, game.log.map((l) => `Y${l.year} ${l.season} (Era ${l.era}): ${l.text}`).join('\n'), 'text/plain');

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
          ) : myTurn && me ? (
            <ActionPanel game={game} data={data} me={me} actions={actions} wizard={wizard} setWizard={setWizard}
              picked={picked} setPicked={setPicked} ships={ships} setShips={setShips} targets={targets} act={act} apply={apply} onTarget={onTarget} go={go} />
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
                setWizard(null);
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
          onConfirm={() => { act(confirm.action); setConfirm(null); }} />
      )}
      {report && <BattleReport game={game} data={data} b={report} onClose={() => setReport(null)} />}
      {game.step === 'gameOver' && !report && <EndScreen game={game} data={data} onExportLog={exportLog} onMenu={onMenu} />}
    </div>
  );
}
