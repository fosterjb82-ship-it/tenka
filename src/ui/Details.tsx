// The content of hover detail popups (see Hover.tsx).

import {
  clanState,
  clanUnitTotals,
  controlledCastles,
  controlledProvinces,
  NEUTRAL,
  UNIT_TYPES,
  unitCost,
  type ClanId,
  type Force,
  type GameData,
  type GameState,
  type Owner,
  type UnitType,
} from '../engine';
import { placeName, rgb } from './logic';
import { UnitIcon, UnitList } from './UnitIcon';
import { CardArt } from './art';

const ERA = ['I', 'II', 'III'];

function ownerName(data: GameData, o: Owner): string {
  return o === NEUTRAL ? 'Neutral garrison' : data.clans[o].name;
}

function Swatch({ data, owner }: { data: GameData; owner: Owner }) {
  const color = owner === NEUTRAL ? 'rgb(120,112,96)' : rgb(data.clans[owner].color);
  return <span className="swatch" style={{ background: color }} />;
}

function faces(ns: number[]): string {
  if (!ns.length) return 'never';
  const sorted = [...ns].sort((a, b) => a - b);
  const run = sorted.every((n, i) => i === 0 || n === sorted[i - 1]! + 1);
  return run && sorted.length > 1 ? `${sorted[0]}–${sorted.at(-1)}` : sorted.join(', ');
}

/** One line of combat stats for a unit type. */
function statLine(data: GameData, t: UnitType): string {
  const u = data.units[t];
  const parts = [`${u.dice} ${u.dice === 1 ? 'die' : 'dice'}${u.attackDice !== u.dice ? ` (${u.attackDice} attacking)` : ''}`];
  if (u.hitsOn.length) parts.push(`hits on ${faces(u.hitsOn)}`);
  if (u.casualtyOn.length) parts.push(`casualty on ${faces(u.casualtyOn)}`);
  if (u.bonusDice) parts.push(`+${u.bonusDice} dice to its army`);
  if (u.rerolls) parts.push(`${u.rerolls} reroll${u.rerolls > 1 ? 's' : ''}`);
  if (u.capacity) parts.push(`carries ${u.capacity}`);
  return parts.join(' · ');
}

export function ProvinceDetail({ game, data, id }: { game: GameState; data: GameData; id: string }) {
  const p = data.provinceById[id];
  const z = data.seaZoneById[id];
  const st = game.provinces[id] ?? game.seaZones[id];
  const forces = (st?.forces ?? {}) as Record<Owner, Force>;
  const closed = game.mods.season.noMarchInto.includes(id);
  return (
    <div className="detail">
      <h4>{placeName(data, id)}</h4>
      {p && (
        <>
          <div className="detail-sub">{p.region}{id === data.rules.game.kyoto ? ' · the capital' : ''}{p.home ? ` · home of the ${data.clans[p.home].name}` : ''}</div>
          <table className="detail-table">
            <tbody>
              <tr><th>Harvest</th><td>+{p.rice} rice, +{p.money} money ({p.type === 'both' ? 'rice & money' : p.type} province)</td></tr>
              <tr><th>Castle</th><td>{p.castle ? `yes, fortify level ${game.provinces[id]?.fortify ?? 0}` : 'no'}</td></tr>
              {p.port && <tr><th>Port</th><td>on {placeName(data, p.port)}: ships may be mustered here</td></tr>}
              <tr><th>Controller</th><td>{(() => { const c = game.provinces[id]?.controller; return c === null || c === undefined ? 'nobody' : <><Swatch data={data} owner={c} />{ownerName(data, c)}</>; })()}</td></tr>
              <tr><th>Borders</th><td>{p.neighbors.length ? p.neighbors.map((n) => placeName(data, n)).join(', ') : 'none: an island, reached only by sea'}</td></tr>
              {p.seaZones.length > 0 && <tr><th>Coast</th><td>{p.seaZones.map((s) => placeName(data, s)).join(', ')}</td></tr>}
            </tbody>
          </table>
        </>
      )}
      {z && (
        <table className="detail-table">
          <tbody>
            <tr><th>Waters</th><td>{z.openOcean ? 'open ocean: no coast, no trade' : 'coastal sea'}</td></tr>
            {z.trade && <tr><th>Trade</th><td>{z.trade}: ships here earn trade income</td></tr>}
            {z.coastalProvinces.length > 0 && <tr><th>Coasts</th><td>{z.coastalProvinces.map((c) => placeName(data, c)).join(', ')}</td></tr>}
            <tr><th>Sails to</th><td>{z.neighbors.map((n) => placeName(data, n)).join(', ')}</td></tr>
          </tbody>
        </table>
      )}
      {closed && <div className="warn">Closed by this season's event: no marching in.</div>}
      <div className="detail-forces">
        {Object.entries(forces).length === 0 && <span className="muted">No units here.</span>}
        {(Object.entries(forces) as [Owner, Force][]).map(([o, f]) => (
          <div key={o}>
            <Swatch data={data} owner={o} /><strong>{ownerName(data, o)}</strong>: <UnitList data={data} units={f.ready} none="—" />
            {UNIT_TYPES.some((t) => (f.routed[t] ?? 0) > 0) && <span className="muted"> · routed: <UnitList data={data} units={f.routed} /></span>}
          </div>
        ))}
      </div>
    </div>
  );
}

/** One army on the board: who, what, and what each unit does. */
export function StackDetail({ game, data, location, owner }: { game: GameState; data: GameData; location: string; owner: Owner }) {
  const f = ((game.provinces[location] ?? game.seaZones[location])?.forces as Record<Owner, Force> | undefined)?.[owner];
  if (!f) return <div className="detail muted">The army has moved on.</div>;
  const types = UNIT_TYPES.filter((t) => (f.ready[t] ?? 0) + (f.routed[t] ?? 0) > 0);
  return (
    <div className="detail">
      <h4><Swatch data={data} owner={owner} />{ownerName(data, owner)} army</h4>
      <div className="detail-sub">in {placeName(data, location)}</div>
      <table className="detail-table units">
        <tbody>
          {types.map((t) => (
            <tr key={t}>
              <th><UnitIcon type={t} size={18} /> {f.ready[t] ?? 0}{f.routed[t] ? <span className="muted"> +{f.routed[t]} routed</span> : ''} {data.units[t].name}</th>
              <td>{statLine(data, t)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {UNIT_TYPES.some((t) => (f.routed[t] ?? 0) > 0) && <div className="small muted">Routed units can't move or fight until they rally at the end of the season.</div>}
    </div>
  );
}

export function UnitDetail({ game, data, unit, clan }: { game: GameState; data: GameData; unit: UnitType; clan: ClanId | null }) {
  const u = data.units[unit];
  const cost = clan ? unitCost(game, clan, unit, data) : u.cost;
  return (
    <div className="detail">
      <h4><UnitIcon type={unit} size={22} /> {u.name}</h4>
      <div className="detail-sub">{u.domain === 'sea' ? 'Ship' : 'Land unit'}{u.locked ? ' · must be unlocked by a card' : ''}</div>
      <table className="detail-table">
        <tbody>
          <tr><th>Battle</th><td>{statLine(data, unit)}</td></tr>
          <tr><th>Muster</th><td>{u.musterable ? `${cost.rice} rice, ${cost.money} money${clan ? ' (your price)' : ''}` : 'cannot be mustered'}</td></tr>
          <tr><th>Upkeep</th><td>{u.upkeepClass === 'land' ? `Winter: 1 rice per ${data.rules.upkeep.landUnitsPerRice} land units` : u.upkeepClass === 'ship' ? `Winter: 1 money per ${data.rules.upkeep.shipsPerMoney} ships` : 'none'}</td></tr>
          <tr><th>Pieces</th><td>{data.pieceLimits[unit]} per clan</td></tr>
        </tbody>
      </table>
    </div>
  );
}

const TYPE_HELP = {
  tactic: 'Played face down when you fight; both sides reveal before the roll.',
  agenda: 'A goal: reveal it (free) once the condition is met to collect the reward.',
  upgrade: 'Develop it (your action, pay its cost) for a lasting effect.',
} as const;

export function CardDetail({ data, id, price }: { data: GameData; id: string; price?: number }) {
  const c = data.cards[id];
  if (!c) return null;
  return (
    <div className="detail">
      <CardArt id={id} className="detail-art" />
      <h4>{c.name}</h4>
      <div className="detail-sub">
        {c.type[0]!.toUpperCase() + c.type.slice(1)} · Era {ERA[c.era - 1]}{c.clan ? ` · ${data.clans[c.clan].name} clan card` : ''}
      </div>
      <p className="detail-text">{c.text}</p>
      <table className="detail-table">
        <tbody>
          {c.side && <tr><th>Who</th><td>{c.side === 'either' ? 'attacker or defender' : `${c.side} only`}</td></tr>}
          {c.requires && <tr><th>Needs</th><td>{c.requires === 'castle' ? 'defending a castle' : 'attacking from the sea'}</td></tr>}
          {c.cost && <tr><th>Cost</th><td>{c.cost.money} money to develop</td></tr>}
          {price !== undefined && <tr><th>Market</th><td>{price} money for you now</td></tr>}
          {!c.clan && <tr><th>Deck</th><td>{c.copies} {c.copies === 1 ? 'copy' : 'copies'} in the Era {ERA[c.era - 1]} deck</td></tr>}
        </tbody>
      </table>
      <div className="small muted">{TYPE_HELP[c.type]}</div>
    </div>
  );
}

export function ClanDetail({ game, data, clan }: { game: GameState; data: GameData; clan: ClanId }) {
  const def = data.clans[clan];
  const c = game.clans[clan] ? clanState(game, clan) : null;
  const t = c ? clanUnitTotals(game, clan) : null;
  return (
    <div className="detail">
      <h4><Swatch data={data} owner={clan} />{def.name}</h4>
      <div className="detail-sub">Home: {placeName(data, def.home)}{c ? ` · ${c.controller === 'human' ? 'you' : `AI (${c.difficulty})`}` : ''}</div>
      <p className="detail-text">{def.passiveText}</p>
      {c && t && (
        <table className="detail-table">
          <tbody>
            <tr><th>Holds</th><td>{controlledProvinces(game, clan).length} provinces, {controlledCastles(game, clan, data).length} castles</td></tr>
            <tr><th>Treasury</th><td>{c.rice} rice, {c.money} money</td></tr>
            <tr><th>Army</th><td><UnitList data={data} units={t} /></td></tr>
            <tr><th>Cards</th><td>{c.hand.length} in hand{c.upgrades.length ? `; in play: ${c.upgrades.map((u) => data.cards[u]?.name).join(', ')}` : ''}</td></tr>
            <tr><th>Ally</th><td>{c.ally ? data.clans[c.ally].name : 'none'}</td></tr>
            <tr><th>Battles won</th><td>{c.battlesWon} this era</td></tr>
          </tbody>
        </table>
      )}
      <div className="small muted">Clan cards: {def.clanCards.map((id) => data.cards[id]?.name).join(', ')}</div>
    </div>
  );
}

export function EventDetail({ data, id }: { data: GameData; id: string }) {
  const ev = data.events[id];
  if (!ev) return null;
  return (
    <div className="detail">
      <CardArt id={id} className="detail-art" />
      <h4>{ev.name}</h4>
      <div className="detail-sub">Season event{ev.nanban ? ' · Nanban (foreign trade)' : ''}</div>
      <p className="detail-text">{ev.text}</p>
      <div className="small muted">Events last until the end of the season.</div>
    </div>
  );
}


/** A symbol cut straight from the map art, so it matches the board exactly. */
function MapIcon({ data, at }: { data: GameData; at: [number, number] }) {
  const size = data.map.board.legend.iconSize;
  const [x, y] = at;
  return (
    <span className="map-icon" style={{
      width: size, height: size, backgroundImage: `url(./${data.map.board.image})`,
      backgroundPosition: `${-(x - size / 2)}px ${-(y - size / 2)}px`, backgroundSize: `${data.map.board.width}px ${data.map.board.height}px`,
    }} />
  );
}

/** Everything the board shows: the map's own symbols plus what the game draws on top. */
export function LegendDetail({ data }: { data: GameData }) {
  const castles = data.map.provinces.filter((p) => p.castle).length;
  const sample = rgb(data.clans.oda.color);
  return (
    <div className="detail legend">
      <h4>Legend</h4>
      <div className="legend-grid">
        <div className="legend-col">
          <div className="legend-head">Map</div>
          <div><MapIcon data={data} at={data.map.board.legend.icons.castle} /> Castle ({castles}): muster and fortify here</div>
          <div><MapIcon data={data} at={data.map.board.legend.icons.port} /> Port: ships can be mustered here</div>
          <div><MapIcon data={data} at={data.map.board.legend.icons.rice} /> Rice province</div>
          <div><MapIcon data={data} at={data.map.board.legend.icons.money} /> Money province</div>
          <div><MapIcon data={data} at={data.map.board.legend.icons.kyoto} /> Kyoto, the capital: hold it to win</div>
          <div><span className="legend-swatch trade">◆</span> Trade route on a sea zone (ships there earn money)</div>
          <div className="legend-head">Clans <span className="muted small">(provinces are tinted by controller)</span></div>
          <div className="legend-clans">
            {data.seatOrder.map((c) => (
              <span key={c}><span className="swatch" style={{ background: rgb(data.clans[c].color) }} />{data.clans[c].name}</span>
            ))}
            <span><span className="swatch" style={{ background: 'rgb(120,112,96)' }} />Neutral</span>
          </div>
        </div>
        <div className="legend-col">
          <div className="legend-head">Units</div>
          <div><span className="legend-chip" style={{ background: sample }}><UnitList data={data} units={{ ashigaru: 3, samurai: 2, daimyo: 1 }} size={14} /></span> an army: icon + count</div>
          <div className="legend-letters small">
            {(['daimyo', 'samurai', 'ashigaru', 'cavalry', 'arquebusier', 'ship'] as UnitType[]).map((t) => (
              <span key={t}><UnitIcon type={t} size={18} /> {data.units[t].name}</span>
            ))}
          </div>
          <div><span className="legend-chip routed" style={{ background: sample }}>↯ <UnitList data={data} units={{ samurai: 1 }} size={14} /></span> routed: can't move or fight until it rallies</div>
          <div><span className="legend-fortify">2</span> castle fortify level</div>
          <div><span className="legend-battle">⚔</span> battle being fought</div>
          <div className="legend-head">Highlights</div>
          <div><span className="legend-swatch" style={{ background: 'rgba(255,214,92,.8)' }} /> selected</div>
          <div><span className="legend-swatch" style={{ background: 'rgba(255,255,255,.9)' }} /> you can move here</div>
          <div><span className="legend-swatch" style={{ background: 'rgba(230,60,50,.85)' }} /> moving here starts a battle</div>
          <div><span className="legend-swatch" style={{ background: 'rgba(120,200,255,.85)' }} /> a choice to pick (retreats, sea routes)</div>
        </div>
      </div>
      <div className="small muted">Rest the pointer on anything for a second for its details. Wheel or + / − to zoom, drag to pan.</div>
    </div>
  );
}
