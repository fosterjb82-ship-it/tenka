// The guided action panel: on your turn every action is a button; picking one
// walks you through its steps (start, units, destination…), with the map
// highlighting what you can click at each step.

import { useState, type ReactNode } from 'react';
import {
  agendaProgress,
  allianceBlock,
  clanUnitTotals,
  clanState,
  controlledCastles,
  controlledProvinces,
  marketPrice,
  upgradeCost,
  type Action,
  type ClanId,
  type GameData,
  type GameState,
  type MarchLeg,
  type UnitCounts,
} from '../engine';
import { AgendaModal, CardView } from './Cards';
import { countUnits, fightsAt, marchAction, marchGo, placeName, rgb, unitsLeft, type Target } from './logic';
import { ClanName, MusterPanel, SellRice, UnitPicker } from './Panels';
import { UnitList } from './UnitIcon';
import { ActionArt } from './art';
import { landHere, shipsIn, type ActionInfo, type ActionKind } from './turn';

/** An action in progress. step 0 = choose where to start. */
export interface Wizard {
  kind: ActionKind;
  from: string | null;
  step: number;
  /** Move only: groups already planned in this March (step 3 reviews them). */
  legs?: MarchLeg[];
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
  /** Plays a finished move (asking first if it starts a battle). */
  go: (t: Target) => void;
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
              <button key={a.kind} className={`action-tile ${a.blocked ? '' : 'ready'}`} disabled={!!a.blocked && a.kind !== 'alliance'} title={a.blocked ?? a.help}
                onClick={() => p.setWizard({ kind: a.kind, from: null, step: 0 })}>
                <ActionArt kind={a.kind} className="tile-art" />
                <strong>{a.label}</strong>
                <span className="small">{a.blocked ?? a.help}</span>
              </button>
            ))}
          </div>
          <FreeActions game={game} data={data} me={me} apply={p.apply} />
          <p className="small muted tip">Tip: click any province or sea for its tile; where your army or castle is, the tile has buttons to move or muster from there.</p>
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
  const legs = wizard.legs ?? [];
  const back = () => {
    if (step === 0) setWizard(null);
    else if (step === 3) {
      // Undo the last group: choose its destination again.
      const last = legs[legs.length - 1] as MarchLeg;
      p.setPicked(last.units);
      setWizard({ ...wizard, step: 2, legs: legs.slice(0, -1) });
    } else if (step === 1 && legs.length) setWizard({ ...wizard, step: 3 });
    else setWizard({ ...wizard, step: step - 1, from: step - 1 === 0 ? null : wizard.from, legs: step - 1 === 0 ? undefined : wizard.legs });
  };
  const choice = (i: number): ReactNode => {
    if (i === 0 && wizard.from) return placeName(data, wizard.from);
    if (i === 1 && step === 2) return <UnitList data={data} units={wizard.kind === 'sail' ? { ship: p.ships } : p.picked} />;
    if (i === 2 && legs.length) return `${legs.length} group${legs.length > 1 ? 's' : ''} planned`;
    return null;
  };
  return (
    <div className="wizard">
      <div className="wizard-head">
        <button onClick={back}>← Back</button>
        <ActionArt kind={wizard.kind} className="wizard-art" />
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
    setWizard({ ...wizard, from, step: 1, legs: undefined });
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
      const legs = wizard.legs ?? [];
      const here = unitsLeft(landHere(game, me, from), legs);
      if (wizard.kind === 'march' && wizard.step === 3) return <MarchReview {...p} from={from} legs={legs} left={here} />;
      if (wizard.step === 1) {
        const chosen = sail ? p.ships : countUnits(p.picked);
        return (
          <>
            {legs.length > 0 && <Planned data={data} game={game} me={me} legs={legs} />}
            <p className="prompt">How many {sail ? 'ships' : 'units'} {legs.length ? 'go in the next group' : 'go'} from {placeName(data, from)}?</p>
            {sail
              ? <UnitPicker data={data} max={{ ship: shipsIn(game, me, from) }} value={{ ship: p.ships }} onChange={(v) => p.setShips(v.ship ?? 0)} game={game} clan={me} />
              : <UnitPicker data={data} max={here} value={p.picked} onChange={p.setPicked} game={game} clan={me} />}
            {chosen > 0 && p.targets.length === 0 && <p className="warn small">These {sail ? 'ships' : 'units'} have nowhere to go{wizard.kind === 'seaMarch' ? ' by sea' : ''}.</p>}
            <button className="primary" disabled={chosen === 0 || p.targets.length === 0} onClick={() => setWizard({ ...wizard, step: 2 })}>
              Next: choose {wizard.kind === 'seaMarch' ? 'where to land' : 'the destination'} →
            </button>
          </>
        );
      }
      return (
        <>
          {legs.length > 0 && <Planned data={data} game={game} me={me} legs={legs} />}
          <p className="prompt">Click a highlighted {sail ? 'sea zone' : 'province'}: <span className="hl-move">white</span> to move, <span className="hl-attack">red</span> to attack. Or choose here:</p>
          <div className="choice-list">
            {p.targets.map((t) => (
              <button key={t.to} className={t.battle ? 'attack' : ''} onClick={() => p.onTarget(t)}>
                {t.battle ? '⚔ ' : ''}{placeName(data, t.to)}<span className="muted small">{t.battle ? ' battle' : ''}</span>
              </button>
            ))}
          </div>
          {wizard.kind === 'march' && !legs.length && countUnits(unitsLeft(landHere(game, me, from), [{ to: '', units: p.picked }])) > 0 && (
            <p className="small muted">The rest stay in {placeName(data, from)} for now: you can send them elsewhere next (only one group may attack).</p>
          )}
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
          <p className="prompt">Choose a clan to propose an alliance to. They may refuse, and asking still uses your turn. Allies can't attack each other and both earn income from the alliance.</p>
          <div className="diplo-list">
            {game.seats.filter((c) => c !== me).map((c) => {
              const block = allianceBlock(game, data, me, c);
              const ok = info.options.includes(c);
              const t = clanUnitTotals(game, c);
              const army = Object.entries(t).filter(([u]) => u !== 'ship').reduce((n, [, v]) => n + v, 0);
              const ally = clanState(game, c).ally;
              return (
                <div key={c} className={`diplo-clan ${ok ? '' : 'blocked'}`} style={{ borderLeftColor: rgb(data.clans[c].color) }}>
                  <div className="diplo-name"><ClanName data={data} clan={c} />{clanState(game, c).controller === 'human' ? ' (player)' : ''}</div>
                  <div className="diplo-stats small">
                    {plural(controlledProvinces(game, c).length, 'province')} · {plural(controlledCastles(game, c, data).length, 'castle')} · {plural(army, 'land unit')}, {plural(t.ship, 'ship')}
                    {ally ? <> · allied with <ClanName data={data} clan={ally} /></> : ''}
                  </div>
                  {ok ? (
                    <button className="primary" onClick={() => act({ type: 'proposeAlliance', clan: me, target: c })}>Propose alliance</button>
                  ) : (
                    <div className="diplo-why small">{block ?? 'Not possible now'}</div>
                  )}
                </div>
              );
            })}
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

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;

/** The groups planned so far in a Move. */
function Planned({ game, data, me, legs }: { game: GameState; data: GameData; me: ClanId; legs: MarchLeg[] }) {
  return (
    <ul className="planned">
      {legs.map((l) => (
        <li key={l.to} className={fightsAt(game, me, l.to) ? 'attack' : ''}>
          {fightsAt(game, me, l.to) ? '⚔ ' : '→ '}<UnitList data={data} units={l.units} size={13} /> to {placeName(data, l.to)}{l.via ? ` (via ${placeName(data, l.via)})` : ''}
        </li>
      ))}
    </ul>
  );
}

/** Step 3 of a Move: send another group from the same province, or march. */
function MarchReview(p: Props & { from: string; legs: MarchLeg[]; left: UnitCounts }) {
  const { game, data, me, from, legs, left, setWizard } = p;
  const wizard = p.wizard as Wizard;
  const action = marchAction(me, from, legs);
  const plan = marchGo(game, action);
  const more = () => {
    p.setPicked(left);
    setWizard({ ...wizard, step: 1 });
  };
  return (
    <>
      <p className="prompt">Planned moves from {placeName(data, from)}:</p>
      <Planned data={data} game={game} me={me} legs={legs} />
      <p className="small">Staying in {placeName(data, from)}: <UnitList data={data} units={left} /></p>
      <div className="buttons">
        <button className={`primary ${plan.battle ? 'attack' : ''}`} onClick={() => p.go(plan)}>{plan.battle ? '⚔ March and attack' : 'March'}</button>
        <button disabled={countUnits(left) === 0} onClick={more}>+ Send another group</button>
      </div>
      <p className="small muted">All the groups move as one action{plan.battle ? '; the battle comes after the other moves' : ''}. Only one group may attack.</p>
    </>
  );
}
