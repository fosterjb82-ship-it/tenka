import { useEffect, useRef, useState } from 'react';
import {
  clanState,
  clanUnitTotals,
  controlledCastles,
  controlledProvinces,
  currentSeason,
  harvestIncome,
  musterCost,
  musterLimit,
  poolRemaining,
  UNIT_TYPES,
  upkeepBill,
  validateAction,
  type Action,
  type ClanId,
  type GameData,
  type GameState,
  type UnitCounts,
  type UnitType,
} from '../engine';
import { allianceButton, EventBanner } from './Cards';
import { countUnits, placeName, rgb } from './logic';
import { UnitIcon, UnitList } from './UnitIcon';
import { CardDetail, ClanDetail, UnitDetail } from './Details';
import { CardArt } from './art';
import { hoverProps } from './Hover';

export function ClanName({ data, clan }: { data: GameData; clan: ClanId }) {
  return (
    <span className="clan-name">
      <span className="swatch" style={{ background: rgb(data.clans[clan].color) }} />
      {data.clans[clan].name}
    </span>
  );
}

export function TopBar({ game, data }: { game: GameState; data: GameData }) {
  const season = currentSeason(game, data);
  const max = data.rules.turmoil.max;
  const active = game.step === 'actions' ? game.order[game.turnIndex] : game.pending[0]?.clan;
  return (
    <section className="panel topbar">
      <div className="season">
        <span className="season-name">{season[0]!.toUpperCase() + season.slice(1)}</span>
        <span>Year {game.year}</span>
        <span>Era {['I', 'II', 'III'][game.era - 1] ?? game.era}</span>
        {game.step === 'actions' && <span className="muted">Month {game.round + 1} of {data.rules.actionsPerSeason}</span>}
        {game.step === 'draft' && <span className="muted">Draft</span>}
      </div>
      <EventBanner game={game} data={data} />
      <div className="turmoil" title="Turmoil: the era ends at the end of the season it reaches the top">
        <span className="label">Turmoil</span>
        {Array.from({ length: max }, (_, i) => (
          <span key={i} className={`pip ${i < game.turmoil ? 'on' : ''}`} />
        ))}
        <span className="muted">{game.turmoil}/{max}</span>
      </div>
      <div className="order">
        {game.order.map((c, i) => (
          <span key={c} {...hoverProps(`clan:${c}`, () => <ClanDetail game={game} data={data} clan={c} />)} className={`order-chip has-detail ${c === active ? 'active' : ''} ${game.step === 'actions' && i < game.turnIndex ? 'done' : ''}`}
            style={{ borderColor: rgb(data.clans[c].color) }}>
            {data.clans[c].name}
          </span>
        ))}
      </div>
    </section>
  );
}

/** Upgrades in play as small picture chips; hover one for the card. */
export function UpgradeChips({ data, ids }: { data: GameData; ids: string[] }) {
  if (!ids.length) return <span className="muted">none yet</span>;
  return (
    <span className="upgrade-chips">
      {ids.map((id, i) => (
        <span key={`${id}-${i}`} {...hoverProps(`card:${id}:`, () => <CardDetail data={data} id={id} />)} className="upgrade-chip has-detail">
          <CardArt id={id} className="chip-art" />
          <span>{data.cards[id]?.name}</span>
        </span>
      ))}
    </span>
  );
}

export function ClanPanel({ game, data, clan }: { game: GameState; data: GameData; clan: ClanId }) {
  const c = clanState(game, clan);
  const h = harvestIncome(game, clan, data);
  const u = upkeepBill(game, clan, data);
  const pool = poolRemaining(game, clan, data);
  const def = data.clans[clan];
  return (
    <section className="panel clan-panel" style={{ borderTopColor: rgb(def.color) }}>
      <h2><ClanName data={data} clan={clan} /> <span className="muted small">(you)</span></h2>
      <div className="resources">
        <div><span className="big">{c.rice}</span> rice</div>
        <div><span className="big">{c.money}</span> money</div>
      </div>
      <div className="small">
        <div>Harvest (Autumn): +{h.rice} rice, +{h.money} money{h.trade.length ? ` (trade ${h.trade.map((t) => t.zone).join(', ')})` : ''}{h.blockaded.length ? `, ${h.blockaded.join(', ')} blockaded` : ''}{h.upgradeMoney ? `, upgrades +${h.upgradeMoney}` : ''}{h.eventRice ? `, event ${h.eventRice > 0 ? '+' : ''}${h.eventRice} rice` : ''}</div>
        <div>Upkeep (Winter): −{u.rice} rice for {u.landUnits} land units{u.riceDiscount ? ` (−${u.riceDiscount} from cards and events)` : ''}{u.riceSurcharge ? ` (+${u.riceSurcharge} Harsh Winter)` : ''}, −{u.money} money for {u.ships} ships</div>
        <div>Pool: <UnitList data={data} units={Object.fromEntries(UNIT_TYPES.filter((t) => t !== 'daimyo').map((t) => [t, pool[t]]))} /> <span className="muted">(left to muster)</span></div>
        {game.options.cards && <div className="upgrades-row">Upgrades: <UpgradeChips data={data} ids={c.upgrades} /></div>}
        <div>Ally: {c.ally ? `${data.clans[c.ally].name} (${c.allianceSeasons} season${c.allianceSeasons === 1 ? '' : 's'})` : c.allianceBarredUntilEra > game.era ? `none (barred until Era ${c.allianceBarredUntilEra})` : 'none'}{c.daimyoAwaitingReturn ? ' · daimyo returns next Spring' : ''}{c.outOfKyotoRace ? ' · out of the race for Kyoto' : ''}</div>
        <div className="muted">{def.passiveText}</div>
      </div>
    </section>
  );
}

export function ClansTable({ game, data, me = null, myTurn = false, apply }: { game: GameState; data: GameData; me?: ClanId | null; myTurn?: boolean; apply?: (a: Action) => boolean }) {
  return (
    <section className="panel">
      <table className="clans">
        <thead>
          <tr><th>Clan</th><th title="Provinces">Prov</th><th title="Castles">Cas</th><th>Rice</th><th>Money</th><th title="Land units / ships">Army</th><th title="Cards in hand / upgrades in play">Cards</th><th>Ally</th></tr>
        </thead>
        <tbody>
          {game.seats.map((id) => {
            const c = clanState(game, id);
            const t = clanUnitTotals(game, id);
            const land = UNIT_TYPES.filter((x) => x !== 'ship').reduce((n, x) => n + t[x], 0);
            return (
              <tr key={id}>
                <td {...hoverProps(`clan:${id}`, () => <ClanDetail game={game} data={data} clan={id} />)} className="has-detail"><ClanName data={data} clan={id} />{c.controller === 'human' ? ' ★' : ''}</td>
                <td>{controlledProvinces(game, id).length}{game.provinces[data.rules.game.kyoto]?.controller === id ? ' 👑' : ''}</td>
                <td>{controlledCastles(game, id, data).length}</td>
                <td>{c.rice}</td>
                <td>{c.money}</td>
                <td>{land}/{t.ship}</td>
                <td title={c.upgrades.map((u) => data.cards[u]?.name).join(', ')}>{c.hand.length}/{c.upgrades.length}</td>
                <td>{c.ally ? data.clans[c.ally].name : apply ? allianceButton(game, data, me, id, myTurn, apply) : ''}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </section>
  );
}

export function Log({ game }: { game: GameState }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    ref.current?.scrollTo({ top: ref.current.scrollHeight });
  }, [game.log.length]);
  return (
    <section className="panel log" ref={ref}>
      {game.log.slice(-300).map((l, i) => (
        <div key={i} className={l.text.startsWith('—') ? 'log-season' : /^Battle at/.test(l.text) ? 'log-battle' : ''}>{l.text}</div>
      ))}
    </section>
  );
}

/** +/− counters for choosing units (0..max of each). */
export function UnitPicker({ data, max, value, onChange, game, clan }: { data: GameData; max: UnitCounts; value: UnitCounts; onChange: (v: UnitCounts) => void; game?: GameState; clan?: ClanId }) {
  return (
    <div className="picker">
      {UNIT_TYPES.filter((t) => (max[t] ?? 0) > 0).map((t) => {
        const n = value[t] ?? 0;
        const set = (k: number) => onChange({ ...value, [t]: Math.max(0, Math.min(max[t] ?? 0, k)) });
        return (
          <div key={t} className="picker-row">
            <span {...(game ? hoverProps(`unit:${t}`, () => <UnitDetail game={game} data={data} unit={t} clan={clan ?? null} />) : {})} className={`unit-name ${game ? 'has-detail' : ''}`}><UnitIcon type={t} size={18} /> {data.units[t].name}</span>
            <button onClick={() => set(n - 1)} disabled={n === 0}>−</button>
            <span className="picker-n">{n}</span>
            <button onClick={() => set(n + 1)} disabled={n >= (max[t] ?? 0)}>+</button>
            <span className="muted">/ {max[t]}</span>
          </div>
        );
      })}
    </div>
  );
}

export function MusterPanel({ game, data, clan, province, apply }: { game: GameState; data: GameData; clan: ClanId; province: string; apply: (a: Action) => boolean }) {
  const [units, setUnits] = useState<UnitCounts>({});
  useEffect(() => setUnits({}), [province]);
  const def = data.provinceById[province]!;
  const [ronin, setRonin] = useState(false);
  const pool = poolRemaining(game, clan, data);
  const limit = musterLimit(game, data, clan, province, units);
  const maxLimit = musterLimit(game, data, clan, province, { ship: 1 });
  const roninMax = game.mods.season.roninForHire;
  const unlocked = clanState(game, clan).unlocked;
  const max: UnitCounts = {};
  for (const t of UNIT_TYPES) {
    const u = data.units[t];
    if (!u.musterable || (u.locked && !unlocked.includes(t)) || (u.domain === 'sea' && !def.port)) continue;
    max[t] = Math.min(pool[t], maxLimit);
  }
  const hired = ronin ? Math.min(roninMax, units.samurai ?? 0) : 0;
  const cost = musterCost(game, data, clan, units, hired);
  const action: Action = { type: 'muster', clan, province, units, ...(hired ? { ronin: hired } : {}) };
  const each = (t: UnitType) => musterCost(game, data, clan, { [t]: 1 });
  const problem = countUnits(units) === 0 ? null : validateAction(game, action, data);
  return (
    <div className="subpanel">
      <h3>Muster at {def.name} <span className="muted small">up to {limit} units</span></h3>
      <UnitPicker data={data} max={max} value={units} onChange={setUnits} game={game} clan={clan} />
      <div className="small">
        Cost: {cost.rice} rice, {cost.money} money.{' '}
        <span className="cost-list">{(Object.keys(max) as UnitType[]).map((t) => <span key={t} title={data.units[t].name}><UnitIcon type={t} size={14} /> {each(t).rice ? `${each(t).rice}r` : ''}{each(t).money ? `${each(t).money}m` : ''}{!each(t).rice && !each(t).money ? 'free' : ''}</span>)}</span>
        {game.mods.season.peasantLevy > 0 && <div>Peasant Levy: up to {game.mods.season.peasantLevy} ashigaru cost no rice.</div>}
      </div>
      {roninMax > 0 && (
        <label className="small"><input type="checkbox" checked={ronin} onChange={(e) => setRonin(e.target.checked)} /> Ronin for Hire: pay for up to {roninMax} samurai in money instead of rice</label>
      )}
      {problem && <div className="warn small">{problem}</div>}
      <button className="primary" disabled={countUnits(units) === 0 || problem !== null} onClick={() => apply(action) && setUnits({})}>
        Muster {countUnits(units) ? <UnitList data={data} units={units} /> : ''}
      </button>
    </div>
  );
}

/** Sell rice for money: a free action, once per season. */
export function SellRice({ game, data, clan, apply }: { game: GameState; data: GameData; clan: ClanId; apply: (a: Action) => boolean }) {
  const c = clanState(game, clan);
  const rate = data.rules.economy.sellRice;
  const maxSell = Math.floor(c.rice / rate.rice) * rate.money;
  const [sell, setSell] = useState(1);
  const off = c.soldRiceThisSeason || maxSell === 0;
  return (
    <span className="sell">
      <select value={Math.min(sell, Math.max(1, maxSell))} onChange={(e) => setSell(Number(e.target.value))} disabled={off}>
        {Array.from({ length: Math.max(1, maxSell) }, (_, i) => i + 1).map((n) => (
          <option key={n} value={n}>{n * rate.rice} rice → {n} money</option>
        ))}
      </select>
      <button disabled={off} onClick={() => apply({ type: 'sellRice', clan, money: Math.min(sell, maxSell) })}
        title={c.soldRiceThisSeason ? 'Already sold this season' : maxSell === 0 ? `Needs ${rate.rice} rice` : 'Free action, once per season'}>
        Sell rice
      </button>
    </span>
  );
}

export function fortifyButton(game: GameState, data: GameData, clan: ClanId, province: string, apply: (a: Action) => boolean) {
  const action: Action = { type: 'fortify', clan, province };
  const problem = validateAction(game, action, data);
  const prov = game.provinces[province]!;
  return (
    <button disabled={problem !== null} title={problem ?? ''} onClick={() => apply(action)}>
      Fortify {placeName(data, province)} to {prov.fortify + 1} ({data.rules.economy.fortifyCost} money)
    </button>
  );
}
