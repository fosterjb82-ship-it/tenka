import { useState, type ReactNode } from 'react';
import {
  agendaProgress,
  allianceBlock,
  bestCard,
  clanState,
  controlledCastles,
  marketPrice,
  playableTactics,
  upgradeCost,
  validateAction,
  type Action,
  type Battle,
  type ClanId,
  type Decision,
  type GameData,
  type GameState,
} from '../engine';
import { BattleSummary, Modal } from './Modals';
import { ClanName } from './Panels';
import { placeName, rgb } from './logic';
import { CardDetail, EventDetail } from './Details';
import { hoverProps } from './Hover';
import { CardArt } from './art';

const ERA = ['I', 'II', 'III'];

export function CardView({ data, id, extra, children, dim, price }: { data: GameData; id: string; extra?: ReactNode; children?: ReactNode; dim?: boolean; price?: number }) {
  const c = data.cards[id];
  if (!c) return null;
  return (
    <div {...hoverProps(`card:${id}:${price ?? ''}`, () => <CardDetail data={data} id={id} price={price} />)} className={`card card-${c.type} has-detail ${dim ? 'dim' : ''}`} style={c.clan ? { borderColor: rgb(data.clans[c.clan].color) } : undefined}>
      <CardArt id={id} className="card-art" />
      <div className="card-head">
        <strong>{c.name}</strong>
        <span className="card-type">{c.type}{c.type === 'upgrade' ? ` · ${c.cost?.money ?? 0}m` : ''}{c.clan ? ` · ${data.clans[c.clan].name}` : ''} · {ERA[c.era - 1]}</span>
      </div>
      <div className="card-text">{c.text}</div>
      {extra && <div className="card-extra">{extra}</div>}
      {children && <div className="card-actions">{children}</div>}
    </div>
  );
}

function AgendaLine({ game, data, clan, id }: { game: GameState; data: GameData; clan: ClanId; id: string }) {
  const p = agendaProgress(game, data, clan, id);
  return <span className={p.met ? 'ok' : 'muted'}>{p.met ? 'Ready to reveal' : `Progress ${p.have}/${p.need}`}</span>;
}

/** The human's hand: agendas show progress; on your turn, reveal agendas and develop upgrades. */
export function HandPanel({ game, data, clan, myTurn, apply }: { game: GameState; data: GameData; clan: ClanId; myTurn: boolean; apply: (a: Action) => boolean }) {
  const c = clanState(game, clan);
  const [reveal, setReveal] = useState<string | null>(null);
  if (!game.options.cards) return null;
  const order = { agenda: 0, upgrade: 1, tactic: 2 } as const;
  const cards = [...c.hand].sort((a, b) => order[data.cards[a]!.type] - order[data.cards[b]!.type] || a.localeCompare(b));
  return (
    <section className="panel hand">
      <h3>Your hand <span className="muted small">{c.hand.length} cards · tactics are played in battle</span></h3>
      {cards.length === 0 && <p className="small muted">No cards.</p>}
      <div className="cards">
        {cards.map((id, i) => {
          const def = data.cards[id]!;
          if (def.type === 'agenda') {
            const met = agendaProgress(game, data, clan, id).met;
            return (
              <CardView key={i} data={data} id={id} extra={<AgendaLine game={game} data={data} clan={clan} id={id} />}>
                {myTurn && met && <button className="primary" onClick={() => setReveal(id)}>Reveal (free)</button>}
              </CardView>
            );
          }
          if (def.type === 'upgrade') {
            const action: Action = { type: 'develop', clan, card: id };
            const problem = myTurn ? validateAction(game, action, data) : null;
            return (
              <CardView key={i} data={data} id={id}>
                {myTurn && <button disabled={problem !== null} title={problem ?? 'Uses your action'} onClick={() => apply(action)}>Develop ({upgradeCost(data, id)} money)</button>}
              </CardView>
            );
          }
          return <CardView key={i} data={data} id={id} />;
        })}
      </div>
      {c.upgrades.length > 0 && (
        <div className="small"><strong>In play:</strong> {c.upgrades.map((u) => data.cards[u]?.name).join(', ')}</div>
      )}
      {reveal && <AgendaModal game={game} data={data} clan={clan} card={reveal} apply={apply} onClose={() => setReveal(null)} />}
    </section>
  );
}

export function AgendaModal({ game, data, clan, card, apply, onClose }: { game: GameState; data: GameData; clan: ClanId; card: string; apply: (a: Action) => boolean; onClose: () => void }) {
  const def = data.cards[card]!;
  const castles = controlledCastles(game, clan, data);
  const needsCastle = def.reward?.some((r) => r.type === 'musterFree' && r.where === 'oneCastle');
  const needsMarket = def.reward?.some((r) => r.type === 'marketFree') && game.market.length > 0;
  const needsTarget = def.condition?.type === 'giveRice';
  const [province, setProvince] = useState(castles.includes(data.clans[clan].home) ? data.clans[clan].home : castles[0]);
  const [marketIndex, setMarketIndex] = useState(() => Math.max(0, game.market.findIndex((m) => m.card === bestCard(data, game.market.map((x) => x.card)))));
  const rivals = game.seats.filter((r) => r !== clan);
  const [target, setTarget] = useState<ClanId | undefined>(rivals[0]);
  const action: Action = {
    type: 'playAgenda',
    clan,
    card,
    ...(needsCastle ? { province } : {}),
    ...(needsMarket ? { marketIndex } : {}),
    ...(needsTarget ? { target } : {}),
  };
  const problem = validateAction(game, action, data);
  return (
    <Modal title={`Reveal ${def.name}`} onClose={onClose}>
      <CardView data={data} id={card} />
      {needsCastle && (
        <label className="form-row">Free units at{' '}
          <select value={province} onChange={(e) => setProvince(e.target.value)}>
            {castles.map((p) => <option key={p} value={p}>{placeName(data, p)}</option>)}
          </select>
        </label>
      )}
      {needsTarget && (
        <label className="form-row">Give rice to{' '}
          <select value={target} onChange={(e) => setTarget(e.target.value as ClanId)}>
            {rivals.map((r) => <option key={r} value={r}>{data.clans[r].name}</option>)}
          </select>
        </label>
      )}
      {needsMarket && (
        <div>
          <p className="small">Take one market card free:</p>
          <div className="cards">
            {game.market.map((m, i) => (
              <CardView key={i} data={data} id={m.card} dim={i !== marketIndex}>
                <button className={i === marketIndex ? 'primary' : ''} onClick={() => setMarketIndex(i)}>{i === marketIndex ? 'Chosen' : 'Choose'}</button>
              </CardView>
            ))}
          </div>
        </div>
      )}
      {problem && <p className="warn small">{problem}</p>}
      <div className="buttons">
        <button className="primary" disabled={problem !== null} onClick={() => apply(action) && onClose()}>Reveal</button>
        <button onClick={onClose}>Cancel</button>
      </div>
    </Modal>
  );
}

export function MarketPanel({ game, data, clan, myTurn, apply }: { game: GameState; data: GameData; clan: ClanId | null; myTurn: boolean; apply: (a: Action) => boolean }) {
  if (!game.options.cards) return null;
  return (
    <section className="panel market">
      <h3>Market <span className="muted small">Trade: buy one card as your action · prices drop 1 a season</span></h3>
      {game.market.length === 0 && <p className="small muted">The market is empty.</p>}
      <div className="cards">
        {game.market.map((m, i) => {
          const price = clan ? marketPrice(game, clan, i, data) : m.price;
          const action: Action | null = clan ? { type: 'trade', clan, index: i } : null;
          const problem = action && myTurn ? validateAction(game, action, data) : 'Not your turn';
          return (
            <CardView key={`${i}-${m.card}`} data={data} id={m.card} price={clan ? price : undefined} extra={<span>Price {price}{price !== m.price ? ` (list ${m.price})` : ''}</span>}>
              {myTurn && action && <button disabled={problem !== null} title={problem ?? ''} onClick={() => apply(action)}>Buy ({price} money)</button>}
            </CardView>
          );
        })}
      </div>
    </section>
  );
}

/** "Propose alliance" button for a rival clan in the clans table. */
export function allianceButton(game: GameState, data: GameData, me: ClanId | null, target: ClanId, myTurn: boolean, apply: (a: Action) => boolean) {
  if (!me || me === target || !myTurn) return null;
  const block = allianceBlock(game, data, me, target);
  if (block) return null;
  return (
    <button className="link small" title="Uses your action; they may refuse" onClick={() => apply({ type: 'proposeAlliance', clan: me, target })}>
      ally?
    </button>
  );
}

export function EventBanner({ game, data }: { game: GameState; data: GameData }) {
  const id = game.events.current;
  const ev = id ? data.events[id] : null;
  if (!game.options.events || !ev) return null;
  return (
    <div {...hoverProps(`event:${ev.id}`, () => <EventDetail data={data} id={ev.id} />)} className={`event-banner has-detail ${ev.effects.length ? '' : 'calm'}`}>
      <CardArt id={ev.id} className="event-art" />
      <span><strong>{ev.name}</strong> <span className="small">{ev.text}</span></span>
    </div>
  );
}

/** A new season card, shown big; play waits until Continue. */
export function SeasonCardModal({ data, id, season, year, onContinue }: { data: GameData; id: string; season: string; year: number; onContinue: () => void }) {
  const ev = data.events[id];
  if (!ev) return null;
  return (
    <Modal title={`${season[0]!.toUpperCase() + season.slice(1)}, Year ${year}`}>
      <div className={`season-card ${ev.effects.length ? '' : 'calm'}`}>
        <CardArt id={id} className="season-art" />
        <div className="season-card-body">
          <div className="small muted">Season event{ev.nanban ? ' · Nanban' : ''}</div>
          <h3>{ev.name}</h3>
          <p>{ev.text}</p>
          {ev.effects.length > 0 && <p className="small muted">Lasts until the end of the season.</p>}
        </div>
      </div>
      <div className="buttons"><button className="primary" autoFocus onClick={onContinue}>Continue</button></div>
    </Modal>
  );
}

// ---- Decisions ---------------------------------------------------------------

type D<T extends Decision['type']> = Extract<Decision, { type: T }>;

export function DraftModal({ game, data, decision, apply }: { game: GameState; data: GameData; decision: D<'draftPick'>; apply: (a: Action) => boolean }) {
  const packet = game.draft?.packets[decision.clan] ?? [];
  const kept = clanState(game, decision.clan).hand;
  const r = data.rules.draft;
  return (
    <Modal title={`Era ${ERA[game.era - 1]} draft: pick ${decision.pick + 1} of ${r.kept}`}>
      <p className="small">Keep one card; the rest pass {r.passDirection[String(game.era)] === 'right' ? 'right' : 'left'}. After {r.kept} picks the leftovers go to the market and you get your clan card.</p>
      <div className="cards">
        {packet.map((id, i) => (
          <CardView key={i} data={data} id={id}>
            <button className="primary" onClick={() => apply({ type: 'draftPick', clan: decision.clan, card: id })}>Keep</button>
          </CardView>
        ))}
      </div>
      {kept.length > 0 && <p className="small"><strong>Kept so far:</strong> {kept.map((k) => data.cards[k]?.name).join(', ')}</p>}
    </Modal>
  );
}

export function TacticModal({ game, data, decision, apply }: { game: GameState; data: GameData; decision: D<'tactic'>; apply: (a: Action) => boolean }) {
  const b = game.battle as Battle;
  const cards = playableTactics(game, data, b, decision.side, decision.clan);
  return (
    <Modal title="Play a tactic?">
      <BattleSummary game={game} data={data} b={b} />
      <p className="small">You are the {decision.side}. Choose one card face down; both sides reveal before the roll.</p>
      <div className="cards">
        {cards.map((id) => (
          <CardView key={id} data={data} id={id}>
            <button className="primary" onClick={() => apply({ type: 'tactic', clan: decision.clan, card: id })}>Play</button>
          </CardView>
        ))}
      </div>
      <div className="buttons"><button onClick={() => apply({ type: 'tactic', clan: decision.clan, card: null })}>No tactic</button></div>
    </Modal>
  );
}

export function KeepCardModal({ game, data, decision, apply }: { game: GameState; data: GameData; decision: D<'keepCard'>; apply: (a: Action) => boolean }) {
  const hand = clanState(game, decision.clan).hand;
  return (
    <Modal title={`Era ${ERA[game.era - 1]} ends`}>
      <p>Keep one card for the next era; the rest are discarded. Upgrades in play stay.</p>
      <div className="cards">
        {hand.map((id, i) => (
          <CardView key={i} data={data} id={id}>
            <button className="primary" onClick={() => apply({ type: 'keepCard', clan: decision.clan, card: id })}>Keep</button>
          </CardView>
        ))}
      </div>
    </Modal>
  );
}

export function AllianceOfferModal({ data, decision, apply }: { data: GameData; decision: D<'allianceOffer'>; apply: (a: Action) => boolean }) {
  const pay = data.clans[decision.clan].passive === 'allianceIncome' ? data.rules.harvest.tokugawaAllianceIncome : data.rules.harvest.allianceIncome;
  return (
    <Modal title="An alliance is offered">
      <p><ClanName data={data} clan={decision.from} /> proposes an alliance.</p>
      <p className="small">Allies gain {pay.rice} rice and {pay.money} money at each Harvest, may pass through each other's provinces and don't fight. Attacking or supporting against an ally is betrayal (turmoil +2). Either ally may leave in Winter.</p>
      <div className="buttons">
        <button className="primary" onClick={() => apply({ type: 'allianceOffer', clan: decision.clan, accept: true })}>Accept</button>
        <button onClick={() => apply({ type: 'allianceOffer', clan: decision.clan, accept: false })}>Refuse</button>
      </div>
    </Modal>
  );
}

export function AllianceExitModal({ game, data, decision, apply }: { game: GameState; data: GameData; decision: D<'allianceExit'>; apply: (a: Action) => boolean }) {
  const ally = clanState(game, decision.clan).ally;
  return (
    <Modal title="Winter: your alliance">
      <p>You may end your alliance with {ally ? <ClanName data={data} clan={ally} /> : 'your ally'} peacefully, with no penalty.</p>
      <div className="buttons">
        <button className="primary" onClick={() => apply({ type: 'allianceExit', clan: decision.clan, leave: false })}>Stay allied</button>
        <button onClick={() => apply({ type: 'allianceExit', clan: decision.clan, leave: true })}>End the alliance</button>
      </div>
    </Modal>
  );
}
