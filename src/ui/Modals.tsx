import { BattleField } from './BattleField';
import { audio } from './audio/audio';
import { AfterRoll, HiddenDice, RollButton, useDice } from './DiceRoll';
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import {
  clanState,
  controlledCastles,
  controlledProvinces,
  defaultResponse,
  dieResult,
  estimateBattle,
  NEUTRAL,
  sideUnits,
  supportUnits,
  UNIT_TYPES,
  type Action,
  type Battle,
  type BattleUnitRef,
  type ClanId,
  type Decision,
  type Die,
  type GameData,
  type GameState,
  type Owner,
  type Side,
} from '../engine';
import { AllianceExitModal, AllianceOfferModal, DraftModal, KeepCardModal, TacticModal } from './Cards';
import { countUnits, marchLegs, placeName, rgb, type Target } from './logic';
import { UnitIcon, UnitList } from './UnitIcon';
import { ClanName } from './Panels';

/**
 * A dialog. "View map" shrinks it to a bar at the bottom of the screen so the
 * map can be looked at, zoomed and panned; the bar brings it back.
 */
export function Modal({ title, children, onClose }: { title: string; children: ReactNode; onClose?: () => void }) {
  const [hidden, setHidden] = useState(false);
  if (hidden) {
    return (
      <div className="modal-min" role="dialog" aria-label={title}>
        <span className="modal-min-title">{title}</span>
        <button className="primary" onClick={() => setHidden(false)}>Show again ▲</button>
      </div>
    );
  }
  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal" onClick={(e) => e.stopPropagation()} role="dialog" aria-label={title}>
        <div className="modal-head">
          <h2>{title}</h2>
          <button className="link view-map" onClick={() => setHidden(true)} title="Hide this dialog to look at the map (zoom and pan work)">🗺 View map</button>
        </div>
        {children}
      </div>
    </div>
  );
}

function ownerLabel(data: GameData, owner: Owner) {
  return owner === NEUTRAL ? <span className="clan-name"><span className="swatch" style={{ background: '#787060' }} />Neutral garrison</span> : <ClanName data={data} clan={owner} />;
}

export function DiceRow({ data, dice, selected, onToggle }: { data: GameData; dice: Die[]; selected?: Set<number>; onToggle?: (i: number) => void }) {
  if (!dice.length) return <span className="muted">no dice</span>;
  return (
    <span className="dice">
      {dice.map((d, i) => (
        <button key={`${i}-${d.face}`} type="button" className={`die ${dieResult(data, d.unit, d.face)} ${selected?.has(i) ? 'sel' : ''}`} disabled={!onToggle}
          onClick={() => onToggle?.(i)} title={`${data.units[d.unit].name}: ${dieResult(data, d.unit, d.face)}`}>
          <UnitIcon type={d.unit} size={10} className="die-unit" />{d.face}
        </button>
      ))}
    </span>
  );
}

/** Who is fighting whom, big and in their colours, with any supporters underneath. */
export function BattleHeader({ data, b }: { data: GameData; b: Battle }) {
  const plate = (side: Side) => {
    const o = side === 'attacker' ? b.attacker : b.defender;
    const colour = o === NEUTRAL ? '#7a7262' : rgb(data.clans[o].color);
    const sup = b.supporters.filter((x) => x.side === side && x.clan !== o);
    const won = b.outcome && b.outcome.winner === side;
    const lost = b.outcome && b.outcome.winner !== side;
    return (
      <div className={`bh-side bh-${side} ${won ? 'bh-won' : ''} ${lost ? 'bh-lost' : ''}`}>
        <div className="bh-plate" style={{ background: colour }}>{o === NEUTRAL ? 'Garrison' : data.clans[o].name}</div>
        <div className="bh-role">{side === 'attacker' ? 'Attacker' : 'Defender'}{sup.length ? ` + ${sup.map((x) => data.clans[x.clan].name).join(', ')}` : ''}</div>
      </div>
    );
  };
  return (
    <div className="battle-header">
      {plate('attacker')}
      <div className="bh-mid">
        <div className="bh-swords">⚔</div>
        <div className="bh-place">{b.kind === 'naval' ? 'Sea battle' : 'Battle'} of {placeName(data, b.location)}{b.bySea ? ', from the sea' : ''}</div>
      </div>
      {plate('defender')}
    </div>
  );
}

export function BattleSummary({ game, data, b: real }: { game: GameState; data: GameData; b: Battle }) {
  // Until the dice have been rolled on screen, nothing that gives the result away is shown.
  const { phase } = useDice(game, real);
  const hidden = phase === 'waiting' || phase === 'rolling';
  const b: Battle = hidden ? { ...real, outcome: null, losses: { attacker: {}, defender: {} }, fallen: [], routed: [] } : real;
  const side = (s: Side) => {
    const who = s === 'attacker' ? b.attacker : b.defender;
    const units =
      s === 'attacker'
        ? b.army
        : (game.provinces[b.location] ?? game.seaZones[b.location])?.forces[b.defender]?.ready ?? {};
    const sup = b.supporters.filter((x) => x.side === s);
    const lost = b.losses[s];
    // Tactics are face down until the dice are rolled.
    const tactic = b.dice.attacker.length + b.dice.defender.length > 0 ? b.tactics[s] : null;
    return (
      <div className="battle-side">
        <div className="side-title">{s === 'attacker' ? 'Attacker' : 'Defender'}: {ownerLabel(data, who)}</div>
        <div className="small"><UnitList data={data} units={b.lineup?.find((f) => f.side === s && !f.support)?.units ?? units} /></div>
        {sup.length > 0 && <div className="small">Support: {sup.map((x) => `${data.clans[x.clan].name}${b.silenced.includes(x.clan) ? ' (dice cancelled)' : ''}`).join(', ')}</div>}
        {tactic && (
          <div className="small">Tactic: <span className={b.cancelled.includes(s) ? 'struck' : ''} title={data.cards[tactic]?.text}>{data.cards[tactic]?.name}</span>{b.cancelled.includes(s) ? ' (cancelled)' : ''}</div>
        )}
        {b.dice[s].length > 0 && <div>{hidden ? <HiddenDice data={data} dice={b.dice[s]} phase={phase} /> : <DiceRow data={data} dice={b.dice[s]} />}</div>}
        {b.outcome && (
          <div className="small">
            Score {b.outcome.score[s]} · lost <UnitList data={data} units={lost} none="nothing" />
          </div>
        )}
      </div>
    );
  };
  return (
    <div className="battle-summary">
      <BattleHeader data={data} b={b} />
      <BattleField game={game} data={data} b={b} />
      <div className="battle-sides">{side('attacker')}{side('defender')}</div>
      {hidden && <RollButton game={game} b={real} />}
      {b.outcome && (
        <div className="battle-result">
          {b.outcome.winner === 'attacker' ? data.clans[b.attacker].name : b.defender === NEUTRAL ? 'The neutral garrison' : data.clans[b.defender].name} wins
          {b.outcome.score.attacker === b.outcome.score.defender ? ' (ties go to the defender)' : ''}.
        </div>
      )}
      <div className="legend small"><span className="die casualty">6</span> casualty <span className="die hit">4</span> hit <span className="die guard">1</span> guard <span className="die miss">3</span> miss</div>
    </div>
  );
}

export function AttackConfirm({ game, data, target, onConfirm, onCancel }: { game: GameState; data: GameData; target: Target; onConfirm: () => void; onCancel: () => void }) {
  const a = target.action;
  const legs = marchLegs(a);
  const others = legs.filter((l) => l.to !== target.to);
  const army = a.type === 'navalMove' ? { ship: a.ships } : legs.length ? legs.find((l) => l.to === target.to)?.units ?? {} : 'units' in a ? a.units : {};
  const clan = a.clan;
  const est = useMemo(() => estimateBattle(game, data, { attacker: clan, location: target.to, army }), [game, data, clan, target.to, army]);
  const forces = (game.provinces[target.to] ?? game.seaZones[target.to])?.forces ?? {};
  const pct = Math.round(est.attackerWins * 100);
  const betrayal = (Object.keys(forces) as Owner[]).some((o) => o !== NEUTRAL && clanState(game, clan).ally === o) || clanState(game, clan).ally === game.provinces[target.to]?.controller;
  return (
    <Modal title={`Attack ${placeName(data, target.to)}?`} onClose={onCancel}>
      <p>You attack with <UnitList data={data} units={army} />{a.type === 'seaMarch' ? ` by sea via ${a.path.join(', ')}` : ''}.</p>
      {others.length > 0 && <p className="small">First, the other groups move: {others.map((l, i) => <span key={l.to}>{i ? '; ' : ''}<UnitList data={data} units={l.units} size={13} /> to {placeName(data, l.to)}</span>)}.</p>}
      {(Object.entries(forces) as [Owner, NonNullable<(typeof forces)[Owner]>][]).map(([o, f]) => (
        <p key={o}>Defending: {ownerLabel(data, o)} with <UnitList data={data} units={f.ready} />{countUnits(f.routed) ? <>, routed <UnitList data={data} units={f.routed} /></> : ''}</p>
      ))}
      {data.provinceById[target.to]?.castle && <p className="small">The castle cancels {game.provinces[target.to]?.fortify} of your hits.</p>}
      <div className="odds">
        <div className="odds-bar"><div style={{ width: `${pct}%` }} /></div>
        <strong>{pct}% to win</strong>
        <span className="small muted">
          {' '}from {est.samples} simulated battles, before any support (yours or others') · expect to lose ~{est.attackerLosses.toFixed(1)}, inflict ~{est.defenderLosses.toFixed(1)}
        </span>
      </div>
      {betrayal && <p className="warn">This attacks your ally: the alliance breaks, turmoil +2.</p>}
      <div className="buttons">
        <button className="primary" onClick={onConfirm}>Attack</button>
        <button onClick={onCancel}>Cancel</button>
      </div>
    </Modal>
  );
}

const sameRef = (a: BattleUnitRef, b: BattleUnitRef) => a.owner === b.owner && a.location === b.location && a.unit === b.unit && a.routed === b.routed;

export function DecisionModal({ game, data, decision, apply }: { game: GameState; data: GameData; decision: Decision; apply: (a: Action) => boolean }) {
  const auto = () => apply(defaultResponse(game, data));
  switch (decision.type) {
    case 'kyotoFirst':
      return (
        <Modal title="You hold Kyoto">
          <p>As the holder of Kyoto you may take the first action this season.</p>
          <div className="buttons">
            <button className="primary" onClick={() => apply({ type: 'kyotoFirst', clan: decision.clan, goFirst: true })}>Go first</button>
            <button onClick={() => apply({ type: 'kyotoFirst', clan: decision.clan, goFirst: false })}>Keep the order</button>
          </div>
        </Modal>
      );
    case 'support':
      return <SupportModal game={game} data={data} decision={decision} apply={apply} />;
    case 'reroll':
      return <RerollModal game={game} data={data} decision={decision} apply={apply} />;
    case 'casualties':
      return <CasualtyModal game={game} data={data} decision={decision} apply={apply} auto={auto} />;
    case 'retreat':
      return (
        <Modal title="Your army must retreat">
          {game.battle && <BattleSummary game={game} data={data} b={game.battle} />}
          <AfterRoll game={game} b={game.battle}>
            <p>Your surviving units retreat{game.battle?.tactics.defender?.startsWith('ordered_retreat') && !game.battle.cancelled.includes('defender') ? ' in good order' : ', routed'}. Choose where (or click a highlighted province):</p>
            <div className="buttons">
              {decision.options.map((o) => (
                <button key={o} onClick={() => apply({ type: 'retreat', clan: decision.clan, to: o })}>{placeName(data, o)}</button>
              ))}
            </div>
          </AfterRoll>
        </Modal>
      );
    case 'disband':
      return <DisbandModal game={game} data={data} decision={decision} apply={apply} auto={auto} />;
    case 'draftPick':
      return <DraftModal game={game} data={data} decision={decision} apply={apply} />;
    case 'tactic':
      return <TacticModal game={game} data={data} decision={decision} apply={apply} />;
    case 'keepCard':
      return <KeepCardModal game={game} data={data} decision={decision} apply={apply} />;
    case 'allianceOffer':
      return <AllianceOfferModal data={data} decision={decision} apply={apply} />;
    case 'allianceExit':
      return <AllianceExitModal game={game} data={data} decision={decision} apply={apply} />;
  }
}

function SupportModal({ game, data, decision, apply }: { game: GameState; data: GameData; decision: Extract<Decision, { type: 'support' }>; apply: (a: Action) => boolean }) {
  const b = game.battle as Battle;
  const mine = supportUnits(game, data, b, decision.clan);
  const own = decision.clan === b.attacker || decision.clan === b.defender;
  return (
    <Modal title={own ? `Bring in your neighbouring units at ${placeName(data, b.location)}?` : `Support the battle at ${placeName(data, b.location)}?`}>
      <BattleSummary game={game} data={data} b={b} />
      <p>You could add {mine.map((r) => `${r.count} ${data.units[r.unit].name.toLowerCase()} (${placeName(data, r.location)})`).join(', ')}. They roll with that side, can be chosen as casualties, and are routed if it loses.</p>
      <div className="buttons">
        {decision.sides.map((s) => (
          <button key={s} className="primary" onClick={() => apply({ type: 'support', clan: decision.clan, side: s })}>
            {own ? 'Support your own side' : `Support the ${s}`} ({s === 'attacker' ? data.clans[b.attacker].name : b.defender === NEUTRAL ? 'neutral' : data.clans[b.defender].name})
          </button>
        ))}
        <button onClick={() => apply({ type: 'support', clan: decision.clan, side: null })}>{own ? 'No support' : 'Stay out'}</button>
      </div>
    </Modal>
  );
}

function RerollModal({ game, data, decision, apply }: { game: GameState; data: GameData; decision: Extract<Decision, { type: 'reroll' }>; apply: (a: Action) => boolean }) {
  const b = game.battle as Battle;
  const dice = b.dice[decision.side];
  const misses = useMemo(() => new Set(dice.flatMap((d, i) => (dieResult(data, d.unit, d.face) === 'miss' ? [i] : []))), [dice, data]);
  const [sel, setSel] = useState<Set<number>>(misses);
  const toggle = (i: number) => setSel((s) => { const n = new Set(s); if (n.has(i)) n.delete(i); else n.add(i); return n; });
  return (
    <Modal title="Your daimyo may reroll">
      <BattleSummary game={game} data={data} b={b} />
      <AfterRoll game={game} b={b}>
        <p>Once per battle, reroll any of your side's dice. Click dice to choose (misses are pre-selected):</p>
        <DiceRow data={data} dice={dice} selected={sel} onToggle={toggle} />
        <div className="buttons">
          <button className="primary" disabled={sel.size === 0} onClick={() => { audio.play('dice'); apply({ type: 'reroll', clan: decision.clan, dice: [...sel].sort((a, c) => a - c) }); }}>Reroll {sel.size}</button>
          <button onClick={() => apply({ type: 'reroll', clan: decision.clan, dice: [] })}>Keep all</button>
        </div>
      </AfterRoll>
    </Modal>
  );
}

function CasualtyModal({ game, data, decision, apply, auto }: { game: GameState; data: GameData; decision: Extract<Decision, { type: 'casualties' }>; apply: (a: Action) => boolean; auto: () => void }) {
  const b = game.battle as Battle;
  const refs = sideUnits(game, data, b, decision.side);
  const need = Math.min(decision.count, refs.reduce((n, r) => n + r.count, 0));
  const [picks, setPicks] = useState<BattleUnitRef[]>([]);
  const picked = picks.reduce((n, p) => n + p.count, 0);
  const get = (r: BattleUnitRef) => picks.find((p) => sameRef(p, r))?.count ?? 0;
  const set = (r: BattleUnitRef, n: number) =>
    setPicks((ps) => [...ps.filter((p) => !sameRef(p, r)), ...(n > 0 ? [{ ...r, count: n }] : [])]);
  return (
    <Modal title={`Choose ${need} casualt${need === 1 ? 'y' : 'ies'}`}>
      <BattleSummary game={game} data={data} b={b} />
      <AfterRoll game={game} b={b}>
      <p className="small">Your daimyo can only fall when he is the last unit on your side.</p>
      <div className="picker">
        {refs.map((r, i) => {
          const n = get(r);
          return (
            <div key={i} className="picker-row">
              <span><UnitIcon type={r.unit} size={16} /> {data.units[r.unit].name}{r.routed ? ' (routed)' : ''} · {r.location === 'army' ? 'attacking army' : placeName(data, r.location)}{r.owner !== decision.clan && r.owner !== NEUTRAL ? ` · ${data.clans[r.owner].name}` : ''}</span>
              <button onClick={() => set(r, n - 1)} disabled={n === 0}>−</button>
              <span className="picker-n">{n}</span>
              <button onClick={() => set(r, n + 1)} disabled={n >= r.count || picked >= need}>+</button>
              <span className="muted">/ {r.count}</span>
            </div>
          );
        })}
      </div>
      <div className="buttons">
        <button className="primary" disabled={picked !== need} onClick={() => apply({ type: 'casualties', clan: decision.clan, picks })}>Confirm ({picked}/{need})</button>
        <button onClick={auto}>Cheapest first</button>
      </div>
      </AfterRoll>
    </Modal>
  );
}

function DisbandModal({ game, data, decision, apply, auto }: { game: GameState; data: GameData; decision: Extract<Decision, { type: 'disband' }>; apply: (a: Action) => boolean; auto: () => void }) {
  const clan = decision.clan;
  const rows: BattleUnitRef[] = [];
  for (const [loc, st] of [...Object.entries(game.provinces), ...Object.entries(game.seaZones)]) {
    const f = st.forces[clan];
    for (const routed of [false, true]) {
      for (const t of UNIT_TYPES) {
        const n = (routed ? f?.routed[t] : f?.ready[t]) ?? 0;
        if (n > 0 && t !== 'daimyo') rows.push({ owner: clan, location: loc, unit: t, routed, count: n });
      }
    }
  }
  const [picks, setPicks] = useState<BattleUnitRef[]>([]);
  const get = (r: BattleUnitRef) => picks.find((p) => sameRef(p, r))?.count ?? 0;
  const set = (r: BattleUnitRef, n: number) => setPicks((ps) => [...ps.filter((p) => !sameRef(p, r)), ...(n > 0 ? [{ ...r, count: n }] : [])]);
  const land = picks.filter((p) => p.unit !== 'ship').reduce((n, p) => n + p.count, 0);
  const ships = picks.filter((p) => p.unit === 'ship').reduce((n, p) => n + p.count, 0);
  return (
    <Modal title="You can't pay upkeep">
      <p>Disband {decision.landUnits} land unit(s) and {decision.ships} ship(s). They return to your pool.</p>
      <div className="picker">
        {rows.map((r, i) => {
          const n = get(r);
          return (
            <div key={i} className="picker-row">
              <span><UnitIcon type={r.unit} size={16} /> {data.units[r.unit].name}{r.routed ? ' (routed)' : ''} · {placeName(data, r.location)}</span>
              <button onClick={() => set(r, n - 1)} disabled={n === 0}>−</button>
              <span className="picker-n">{n}</span>
              <button onClick={() => set(r, n + 1)} disabled={n >= r.count}>+</button>
            </div>
          );
        })}
      </div>
      <div className="buttons">
        <button className="primary" disabled={land !== decision.landUnits || ships !== decision.ships}
          onClick={() => apply({ type: 'disband', clan, removals: picks.map((p) => ({ location: p.location, unit: p.unit, count: p.count, routed: p.routed })) })}>
          Disband
        </button>
        <button onClick={auto}>Cheapest first</button>
      </div>
    </Modal>
  );
}

/** A finished battle: play waits on this until Continue. Yours say how it went for you. */
export function BattleResult({ game, data, b, me, onContinue }: { game: GameState; data: GameData; b: Battle; me: ClanId | null; onContinue: () => void }) {
  const side = !me ? null : b.attacker === me ? 'attacker' : b.defender === me ? 'defender' : b.supporters.find((x) => x.clan === me)?.side ?? null;
  const { phase } = useDice(game, b);
  const landed = phase === 'shown' || phase === 'none';
  const verdict = !landed ? (side ? 'Your battle' : 'Battle') : side && b.outcome ? (b.outcome.winner === side ? 'Victory!' : 'Defeat') : 'Battle result';
  return (
    <Modal title={verdict}>
      <BattleSummary game={game} data={data} b={b} />
      <AfterRoll game={game} b={b}>
        <div className="buttons"><button className="primary" autoFocus onClick={onContinue}>Continue</button></div>
      </AfterRoll>
    </Modal>
  );
}

/** The result of a battle you took part in: a card in the corner that doesn't stop play (closes itself after a while). */
export function BattleReport({ game, data, b, onClose }: { game: GameState; data: GameData; b: Battle; onClose: () => void }) {
  const [hover, setHover] = useState(false);
  useEffect(() => {
    if (hover) return;
    const t = setTimeout(onClose, 15000);
    return () => clearTimeout(t);
  }, [hover, onClose, b.id]);
  return (
    <div className="battle-toast" role="status" aria-label={`Battle of ${placeName(data, b.location)}`} onMouseEnter={() => setHover(true)} onMouseLeave={() => setHover(false)}>
      <div className="toast-head">
        <strong>Battle of {placeName(data, b.location)}</strong>
        <button className="link" onClick={onClose} aria-label="Close">✕</button>
      </div>
      <BattleSummary game={game} data={data} b={b} />
    </div>
  );
}

export function EndScreen({ game, data, onExportLog, onMenu, onChronicle }: { game: GameState; data: GameData; onExportLog: () => void; onMenu: () => void; onChronicle: () => void }) {
  const w = game.winner!;
  const standings = [...game.seats].sort((a, b) => controlledProvinces(game, b).length - controlledProvinces(game, a).length);
  return (
    <Modal title={`${data.clans[w.clan].name} rules the realm`}>
      <p className="winner" style={{ color: rgb(data.clans[w.clan].color) }}>
        {w.type === 'domination' ? 'Domination' : w.type === 'shogunate' ? 'Shogunate' : 'Victory on provinces'}: {w.reason}.
      </p>
      <p className="small">Ended in Era {game.era}, {game.seasonIndex === 3 ? 'Winter' : ['Spring', 'Summer', 'Autumn'][game.seasonIndex]} of Year {game.year}, after {game.nextBattleId - 1} battles.</p>
      <table className="clans">
        <thead><tr><th>Clan</th><th>Provinces</th><th>Castles</th><th>Money</th></tr></thead>
        <tbody>
          {standings.map((c: ClanId) => (
            <tr key={c}><td><ClanName data={data} clan={c} />{game.clans[c]?.controller === 'human' ? ' ★' : ''}</td><td>{controlledProvinces(game, c).length}</td><td>{controlledCastles(game, c, data).length}</td><td>{game.clans[c]?.money}</td></tr>
          ))}
        </tbody>
      </table>
      <div className="buttons">
        <button className="primary" onClick={onChronicle}>📜 Read the chronicle of this war</button>
        <button onClick={onExportLog}>Export game log</button>
        <button onClick={onMenu}>Main menu</button>
      </div>
    </Modal>
  );
}
