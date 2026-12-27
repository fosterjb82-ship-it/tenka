// The tactic card each side played, as a picture chip in the battle screen.
// Hover it for the card and for what it actually did in this battle.

import { dieResult, NEUTRAL, type Battle, type GameData, type Side } from '../engine';
import { CardArt } from './art';
import { CardDetail } from './Details';
import { hoverProps } from './Hover';

const plural = (n: number, word: string, many = `${word}s`) => `${n} ${n === 1 ? word : many}`;

/** What a side's tactic did in this battle, in plain words. */
export function tacticImpact(data: GameData, b: Battle, side: Side): string[] {
  const card = b.tactics[side];
  if (!card) return [];
  const foe: Side = side === 'attacker' ? 'defender' : 'attacker';
  if (b.cancelled.includes(side)) {
    const by = b.tactics[foe];
    return [`Cancelled${by ? ` by the enemy's ${data.cards[by]?.name}` : ''}: it had no effect.`];
  }
  const out = [...(b.tacticLog?.[side] ?? [])].map((t) => `${t}.`);
  const owner = side === 'attacker' ? b.attacker : b.defender;
  const own = b.dice[side].filter((d) => d.owner === owner);
  const won = b.outcome ? b.outcome.winner === side : null;
  const ifWin = 'Had no effect: it only works for the winner.';
  for (const e of data.cards[card]?.effects ?? []) {
    switch (e.type) {
      case 'addDice':
        out.push(`Rolled ${plural(e.amount ?? 0, 'extra die', 'extra dice')}.`);
        break;
      case 'addGuards':
        out.push(`Added ${plural(e.amount ?? 0, 'guard')}, each cancelling an enemy hit or casualty.`);
        break;
      case 'castleCancel':
        out.push(`The castle cancelled ${plural(e.amount ?? 0, 'more hit')}.`);
        break;
      case 'casualtyOn': {
        const faces = e.faces ?? [];
        const turned = own.filter((d) => faces.includes(d.face) && dieResult(data, d.unit, d.face) !== 'casualty').length;
        if (b.dice[side].length) out.push(turned ? `${plural(turned, faces.join(' or '))} rolled became casualties instead of hits.` : `No ${faces.join(' or ')}s were rolled, so it changed nothing.`);
        break;
      }
      case 'cavalryDice':
      case 'cavalryDiceTotal': {
        const n = own.filter((d) => d.unit === 'cavalry').length;
        if (b.dice[side].length) out.push(n ? `The cavalry rolled ${plural(n, 'die', 'dice')} in all.` : 'No cavalry fought, so it changed nothing.');
        break;
      }
      case 'cavalryPierce':
        out.push("The cavalry's casualties could not be cancelled by guards.");
        break;
      case 'noRout':
        if (won) out.push('Not needed: this side won.');
        break;
      case 'destroyRouted':
      case 'killDaimyo':
        if (won === false) out.push(ifWin);
        break;
      case 'preventRetreat':
        if (won === false) out.push('Had no effect: the defender won.');
        break;
    }
  }
  return out;
}

function TacticDetail({ data, b, side, pending }: { data: GameData; b: Battle; side: Side; pending: boolean }) {
  const card = b.tactics[side]!;
  const owner = side === 'attacker' ? b.attacker : b.defender;
  const impact = pending ? [] : tacticImpact(data, b, side);
  return (
    <div className="tactic-detail">
      <CardDetail data={data} id={card} />
      <div className="detail tactic-impact">
        <div className="small muted">Played by {owner === NEUTRAL ? 'the garrison' : data.clans[owner].name} ({side})</div>
        <strong>In this battle</strong>
        {pending ? <p className="small">Roll the dice to see what it does.</p> : <ul>{impact.map((t, i) => <li key={i}>{t}</li>)}</ul>}
      </div>
    </div>
  );
}

/** The card a side played, as a picture chip; hover for the card and what it did. */
export function TacticChip({ data, b, side, pending = false }: { data: GameData; b: Battle; side: Side; pending?: boolean }) {
  const card = b.tactics[side];
  if (!card) return <span className="small muted">No tactic played</span>;
  const cancelled = b.cancelled.includes(side);
  return (
    <span
      {...hoverProps(`tactic:${b.id}:${side}:${pending}`, () => <TacticDetail data={data} b={b} side={side} pending={pending} />)}
      className={`tactic-chip has-detail ${cancelled ? 'cancelled' : ''}`}
    >
      <CardArt id={card} className="tactic-art" />
      <span className="tactic-text">
        <span className="tactic-kind">Tactic{cancelled ? ' · cancelled' : ''}</span>
        <span className="tactic-name">{data.cards[card]?.name}</span>
      </span>
      <span className="tactic-info" aria-hidden>ⓘ</span>
    </span>
  );
}
