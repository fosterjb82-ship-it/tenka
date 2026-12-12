// The "since your last turn" report and the turn banner across the top.

import { useState, type ReactElement } from 'react';
import { activeClan, NEUTRAL, type ClanId, type GameData, type GameState, type Owner } from '../engine';
import { CardArt } from './art';
import { CardDetail } from './Details';
import { hoverProps } from './Hover';
import { rgb } from './logic';
import type { ReportItem } from './chronicle';

const ICONS: Record<string, ReactElement> = {
  // A castle keep.
  capture: <path d="M3 21 L5 15 H19 L21 21 Z M7 15 V12 H17 V15 Z M5 12 L12 7 L19 12 Z M9 7 V5 H15 V7 Z M7.5 5 L12 2 L16.5 5 Z" />,
  // A flag on a pole.
  provinces: <path d="M5 22 V2 H6.6 V22 Z M6.6 3 H19 L16 7 L19 11 H6.6 Z" />,
  // Crossed swords.
  battle: <path d="M3 3 L5.5 3 L15 13 L13 15 L3 5.5 Z M21 3 L18.5 3 L9 13 L11 15 L21 5.5 Z M7 15 L9 17 L5 21 L3 19 Z M17 15 L15 17 L19 21 L21 19 Z" />,
  // Two clasped hands, simplified to linked rings.
  alliance: <path fillRule="evenodd" d="M8 6 A6 6 0 1 1 8 18 A6 6 0 1 1 8 6 Z M8 8.4 A3.6 3.6 0 1 0 8 15.6 A3.6 3.6 0 1 0 8 8.4 Z M16 6 A6 6 0 1 1 16 18 A6 6 0 1 1 16 6 Z M16 8.4 A3.6 3.6 0 1 0 16 15.6 A3.6 3.6 0 1 0 16 8.4 Z" />,
  // A dagger.
  betrayal: <path d="M18 2 L21 5 L10 16 L8 14 Z M7 13 L11 17 L9.5 18.5 L8.2 17.2 L4 21.4 L2.6 20 L6.8 15.8 L5.5 14.5 Z" />,
  // A helmet with a crest, struck through.
  daimyoKilled: <path d="M4 4 L20 20 L18.6 21.4 L2.6 5.4 Z M6 15 C6 9 18 9 18 15 Z M3.5 15.6 H20.5 L19 18 H5 Z M6 2.5 C8 7 16 7 18 2.5 C15.5 5 8.5 5 6 2.5 Z" />,
  // A sun disc over hills.
  era: <path d="M12 4 A6 6 0 1 1 12 16 A6 6 0 1 1 12 4 Z M1 22 L8 14 L12 18 L16 13 L23 22 Z" />,
};

export function ReportIcon({ item, data }: { item: ReportItem; data: GameData }) {
  if (item.card) return <CardArt id={item.card} className="report-art" />;
  const color = item.clan && item.clan !== NEUTRAL ? rgb(data.clans[item.clan].color) : '#6b6258';
  return (
    <svg className="report-icon" viewBox="0 0 24 24" width={22} height={22} fill={color} aria-hidden>
      {ICONS[item.kind] ?? ICONS.provinces}
    </svg>
  );
}

/** What the other clans did since your last turn. Hovering a line highlights the place on the map. */
export function SinceReport({ data, items, onFocus }: { data: GameData; items: ReportItem[]; onFocus: (place: string | null) => void }) {
  const [open, setOpen] = useState(true);
  if (!items.length) return null;
  return (
    <div className="since-report">
      <button className="link since-head" onClick={() => setOpen(!open)}>
        <strong>Since your last turn</strong> <span className="muted small">{items.length} event{items.length === 1 ? '' : 's'} {open ? '▾' : '▸'}</span>
      </button>
      {open && (
        <ul>
          {items.map((it, i) => {
            const hover = it.card ? hoverProps(`card:${it.card}:`, () => <CardDetail data={data} id={it.card!} />) : {};
            return (
              <li key={i} className={`${it.bad ? 'bad' : ''} ${it.good ? 'good' : ''} ${it.card ? 'has-detail' : ''}`} {...hover}
                onMouseEnter={(e) => { (hover as { onMouseEnter?: (e: React.MouseEvent) => void }).onMouseEnter?.(e); if (it.place) onFocus(it.place); }}
                onMouseLeave={(e) => { (hover as { onMouseLeave?: (e: React.MouseEvent) => void }).onMouseLeave?.(e); onFocus(null); }}>
                <ReportIcon item={it} data={data} />
                <span>{it.text}</span>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

/** What the clan whose turn it is just decided (the AI's reason line), if recent. */
function lastAiWhy(game: GameState, data: GameData, clan: ClanId): string | null {
  const tag = `${data.clans[clan].name} (AI): `;
  for (let i = game.log.length - 1, n = 0; i >= 0 && n < 12; i--, n++) {
    const t = game.log[i]!.text;
    if (t.startsWith(tag)) return t.slice(tag.length);
    if (t.startsWith('— ')) break;
  }
  return null;
}

const DECISION: Record<string, string> = {
  support: 'deciding whether to support', tactic: 'choosing a tactic', reroll: 'deciding on a reroll', casualties: 'choosing casualties',
  retreat: 'choosing where to retreat', disband: 'disbanding units for upkeep', draftPick: 'drafting cards', keepCard: 'choosing a card to keep',
  allianceOffer: 'answering an alliance offer', allianceExit: 'deciding on the alliance', kyotoFirst: 'deciding whether to go first',
};

/** The bar across the top: whose turn it is and what is happening, plus the watch toggle. */
export function TurnBanner({ game, data, me, watch, setWatch }: { game: GameState; data: GameData; me: ClanId | null; watch: boolean; setWatch: (w: boolean) => void }) {
  const active = activeClan(game);
  const decision = game.pending[0];
  const color = (o: Owner | null | undefined) => (o && o !== NEUTRAL ? rgb(data.clans[o].color) : '#6b6258');
  let main: string;
  let sub: string | null = null;
  let mine = false;
  if (game.step === 'gameOver') main = game.winner ? `${data.clans[game.winner.clan].name} rules the realm` : 'The game is over';
  else if (active === me && me) {
    mine = true;
    main = decision ? 'Your decision' : 'Your turn';
    sub = decision ? DECISION[decision.type] ?? null : 'choose one action';
  } else if (active) {
    main = `${data.clans[active].name}'s turn`;
    sub = decision ? DECISION[decision.type] ?? null : lastAiWhy(game, data, active);
    if (game.clans[active]?.controller === 'ai') main += ' (AI)';
  } else main = '…';
  const b = game.battle;
  return (
    <div className={`turn-banner ${mine ? 'mine' : ''}`} style={{ borderBottomColor: color(active) }}>
      <span className="banner-swatch" style={{ background: color(active) }} />
      <strong className="banner-main">{main}</strong>
      {sub && <span className="banner-sub">{sub}</span>}
      {b && (
        <span className="banner-battle">
          ⚔ Battle at {data.provinceById[b.location]?.name ?? b.location}: {data.clans[b.attacker].name} attacks {b.defender === NEUTRAL ? 'the neutral garrison' : data.clans[b.defender].name}
        </span>
      )}
      <label className="banner-watch" title="Play the other clans' turns slowly, showing each move on the map. Off: they play instantly and you get a report on your turn.">
        <input type="checkbox" checked={watch} onChange={(e) => setWatch(e.target.checked)} /> Watch other players' turns
      </label>
    </div>
  );
}
