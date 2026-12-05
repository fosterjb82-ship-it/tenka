// The guided action panel: on your turn every action is a button; picking one
// walks you through its steps (start, units, destination…), with the map
// highlighting what you can click at each step.

import { useState, type ReactNode } from 'react';
import {
  agendaProgress,
  clanState,
  marketPrice,
  upgradeCost,
  type Action,
  type ClanId,
  type GameData,
  type GameState,
  type UnitCounts,
} from '../engine';
import { AgendaModal, CardView } from './Cards';
import { countUnits, placeName, type Target } from './logic';
import { ClanName, MusterPanel, SellRice, UnitPicker } from './Panels';
import { UnitList } from './UnitIcon';
import { landHere, shipsIn, type ActionInfo, type ActionKind } from './turn';

/** An action in progress. step 0 = choose where to start. */
export interface Wizard {
  kind: ActionKind;
  from: string | null;
  step: number;
}

/** Actions played on the map (start → units → destination). */
export const MAP_ACTIONS: ActionKind[] = ['march', 'seaMarch', 'sail'];

interface Props {
  game: GameState;
  data: GameData;
  me: ClanId;
  actions: ActionInfo[];
  wizard: Wizard | null;
  setWizard: (w: Wizard | null) => void;
  picked: UnitCounts;
  setPicked: (u: UnitCounts) => void;
  ships: number;
  setShips: (n: number) => void;
  targets: Target[];
  /** Plays a turn action (clears the wizard when it succeeds). */
  act: (a: Action) => boolean;
  /** Plays a free action. */
  apply: (a: Action) => boolean;
  onTarget: (t: Target) => void;
}

export function ActionPanel(p: Props) {
  const { game, data, me, actions, wizard } = p;
  return (
    <div className="turn">
      <div className="turn-head">
        <h3>Your turn</h3>
        <span className="muted small">Month {game.round + 1} of {data.rules.actionsPerSeason} · one action, then play passes on</span>
      </div>
      {wizard ? <Steps {...p} wizard={wizard} info={actions.find((a) => a.kind === wizard.kind)!} /> : (
        <>
          <div className="action-grid">
            {actions.map((a) => (
              <button key={a.kind} className={`action-tile ${a.blocked ? '' : 'ready'}`} disabled={!!a.blocked} title={a.blocked ?? a.help}
                onClick={() => p.setWizard({ kind: a.kind, from: null, step: 0 })}>
                <strong>{a.label}</strong>
                <span className="small">{a.blocked ?? a.help}</span>
              </button>
            ))}
          </div>
          <FreeActions game={game} data={data} me={me} apply={p.apply} />
          <p className="small muted tip">Shortcut: click your army on the map to move it, or your castle to muster.</p>
        </>
      )}
    </div>
  );
}

function FreeActions({ game, data, me, apply }: { game: GameState; data: GameData; me: ClanId; apply: (a: Action) => boolean }) {
  const c = clanState(game, me);
  const ready = [...new Set(c.hand)].filter((id) => data.cards[id]?.type === 'agenda' && agendaProgress(game, data, me, id).met);
  const [reveal, setReveal] = useState<string | null>(null);
  return (
    <div className="free-actions">
      <div className="small"><strong>Free actions</strong> <span className="muted">(don’t use your turn)</span></div>
      <div className="free-row">
        <SellRice game={game} data={data} clan={me} apply={apply} />
        {ready.map((id) => (
          <button key={id} className="primary" onClick={() => setReveal(id)}>Reveal agenda: {data.cards[id]?.name}</button>
        ))}
      </div>
      {reveal && <AgendaModal game={game} data={data} clan={me} card={reveal} apply={apply} onClose={() => setReveal(null)} />}
    </div>
  );
}

function Steps(p: Props & { wizard: Wizard; info: ActionInfo }) {
  const { data, wizard, info, setWizard } = p;
  const step = wizard.step;
  const back = () => {
    if (step === 0) setWizard(null);
    else setWizard({ ...wizard, step: step - 1, from: step - 1 === 0 ? null : wizard.from });
  };
  const choice = (i: number): ReactNode => {
    if (i === 0 && wizard.from) return placeName(data, wizard.from);
    if (i === 1 && step > 1) return <UnitList data={data} units={wizard.kind === 'sail' ? { ship: p.ships } : p.picked} />;
    return null;
  };
  return (
    <div className="wizard">
      <div className="wizard-head">
        <button onClick={back}>← Back</button>
        <strong>{info.label}</strong>
        <button className="link" onClick={() => setWizard(null)}>Cancel</button>
      </div>
      <ol className="wizard-steps">
        {info.steps.map((s, i) => (
          <li key={i} className={i === step ? 'current' : i < step ? 'done' : ''}>
            {s}{choice(i) && <span className="choice">: {choice(i)}</span>}
          </li>
        ))}
      </ol>
      <div className="wizard-body">
        <StepBody {...p} />
      </div>
    </div>
  );
}

function StepBody(p: Props & { wizard: Wizard; info: ActionInfo }) {
  const { game, data, me, wizard, info, setWizard, act } = p;
  const pick = (from: string) => {
    if (wizard.kind === 'sail') p.setShips(shipsIn(game, me, from));
    else if (wizard.kind !== 'muster' && wizard.kind !== 'fortify') p.setPicked(landHere(game, me, from));
    setWizard({ ...wizard, from, step: 1 });
  };

  // Map actions and castle actions start by choosing a place.
  if (wizard.step === 0 && (MAP_ACTIONS.includes(wizard.kind) || wizard.kind === 'muster' || wizard.kind === 'fortify')) {
    return (
      <>
        <p className="prompt">Click a <span className="hl-option">highlighted</span> {wizard.kind === 'sail' ? 'sea zone' : 'province'} on the map, or choose here:</p>
        <div className="choice-list">
          {info.options.map((id) => (
            <button key={id} onClick={() => pick(id)}>
              {placeName(data, id)}
              <span className="muted small"> {wizard.kind === 'sail' ? <UnitList data={data} units={{ ship: shipsIn(game, me, id) }} size={13} /> : wizard.kind === 'fortify' ? `level ${game.provinces[id]?.fortify ?? 0}` : wizard.kind === 'muster' ? '' : <UnitList data={data} units={landHere(game, me, id)} size={13} />}</span>
            </button>
          ))}
        </div>
      </>
    );
  }

  const from = wizard.from as string;
  switch (wizard.kind) {
    case 'march':
    case 'seaMarch':
    case 'sail': {
      const sail = wizard.kind === 'sail';
      if (wizard.step === 1) {
        const chosen = sail ? p.ships : countUnits(p.picked);
        return (
          <>
            <p className="prompt">How many {sail ? 'ships' : 'units'} go from {placeName(data, from)}?</p>
            {sail
              ? <UnitPicker data={data} max={{ ship: shipsIn(game, me, from) }} value={{ ship: p.ships }} onChange={(v) => p.setShips(v.ship ?? 0)} game={game} clan={me} />
              : <UnitPicker data={data} max={landHere(game, me, from)} value={p.picked} onChange={p.setPicked} game={game} clan={me} />}
            {chosen > 0 && p.targets.length === 0 && <p className="warn small">These {sail ? 'ships' : 'units'} have nowhere to go{wizard.kind === 'seaMarch' ? ' by sea' : ''}.</p>}
            <button className="primary" disabled={chosen === 0 || p.targets.length === 0} onClick={() => setWizard({ ...wizard, step: 2 })}>
              Next: choose {wizard.kind === 'seaMarch' ? 'where to land' : 'the destination'} →
            </button>
          </>
        );
      }
      return (
        <>
          <p className="prompt">Click a highlighted {sail ? 'sea zone' : 'province'}: <span className="hl-move">white</span> to move, <span className="hl-attack">red</span> to attack. Or choose here:</p>
          <div className="choice-list">
            {p.targets.map((t) => (
              <button key={t.to} className={t.battle ? 'attack' : ''} onClick={() => p.onTarget(t)}>
                {t.battle ? '⚔ ' : ''}{placeName(data, t.to)}<span className="muted small">{t.battle ? ' battle' : ''}</span>
              </button>
            ))}
          </div>
        </>
      );
    }
    case 'muster':
      return <MusterPanel game={game} data={data} clan={me} province={from} apply={act} />;
    case 'fortify': {
      const lvl = game.provinces[from]?.fortify ?? 0;
      return (
        <>
          <p className="prompt">Raise {placeName(data, from)} from level {lvl} to {lvl + 1} for {data.rules.economy.fortifyCost} money?</p>
          <button className="primary" onClick={() => act({ type: 'fortify', clan: me, province: from })}>Fortify</button>
        </>
      );
    }
    case 'trade':
      return (
        <>
          <p className="prompt">Choose a card to buy (you have {clanState(game, me).money} money):</p>
          <div className="cards">
            {game.market.map((m, i) => {
              const ok = info.options.includes(String(i));
              const price = marketPrice(game, me, i, data);
              return (
                <CardView key={`${i}-${m.card}`} data={data} id={m.card} price={price} dim={!ok}>
                  <button className="primary" disabled={!ok} onClick={() => act({ type: 'trade', clan: me, index: i })}>Buy ({price} money)</button>
                </CardView>
              );
            })}
          </div>
        </>
      );
    case 'develop':
      return (
        <>
          <p className="prompt">Choose an upgrade to put into play (you have {clanState(game, me).money} money):</p>
          <div className="cards">
            {[...new Set(clanState(game, me).hand)].filter((id) => data.cards[id]?.type === 'upgrade').map((id) => (
              <CardView key={id} data={data} id={id} dim={!info.options.includes(id)}>
                <button className="primary" disabled={!info.options.includes(id)} onClick={() => act({ type: 'develop', clan: me, card: id })}>Develop ({upgradeCost(data, id)} money)</button>
              </CardView>
            ))}
          </div>
        </>
      );
    case 'alliance':
      return (
        <>
          <p className="prompt">Propose an alliance to (they may refuse; it still uses your turn):</p>
          <div className="choice-list">
            {info.options.map((c) => (
              <button key={c} onClick={() => act({ type: 'proposeAlliance', clan: me, target: c as ClanId })}><ClanName data={data} clan={c as ClanId} /></button>
            ))}
          </div>
        </>
      );
    case 'rest':
      return (
        <>
          <p className="prompt">Rest this month and gain {data.rules.economy.restRice} rice?</p>
          <button className="primary" onClick={() => act({ type: 'rest', clan: me })}>Rest</button>
        </>
      );
  }
}
