// Your clan at a glance, across the top of the screen: rice and money (with
// what the Harvest and Upkeep will do to them), your army and what is left to
// muster, your lands, cards and ally, and every season effect now in force.

import {
  clanState, clanUnitTotals, controlledCastles, controlledProvinces, currentSeason, harvestIncome, poolRemaining, upkeepBill, UNIT_TYPES,
  type ClanId, type GameData, type GameState,
} from '../engine';
import { activeEffects } from './effects';
import { rgb } from './logic';
import { UpgradeChips } from './Panels';
import { UnitIcon } from './UnitIcon';

function RiceIcon() {
  return (
    <svg viewBox="-12 -16 24 18" className="sb-icon" aria-hidden>
      {[[-6, -3.5], [6, -3.5], [0, -10]].map(([x, y], i) => (
        <g key={i}>
          <ellipse cx={x} cy={y} rx={6} ry={4.2} fill="#e2c77c" stroke="#7a5f26" strokeWidth={0.9} />
          <line x1={x! - 3} y1={y! - 3.6} x2={x! - 3} y2={y! + 3.6} stroke="#7a5f26" strokeWidth={0.9} />
          <line x1={x! + 3} y1={y! - 3.6} x2={x! + 3} y2={y! + 3.6} stroke="#7a5f26" strokeWidth={0.9} />
        </g>
      ))}
    </svg>
  );
}

function CoinIcon() {
  return (
    <svg viewBox="-10 -10 20 20" className="sb-icon" aria-hidden>
      <circle r={8.5} fill="#e9b93a" stroke="#7a5a10" strokeWidth={1.2} />
      <rect x={-2.6} y={-2.6} width={5.2} height={5.2} fill="#fff6d8" stroke="#7a5a10" strokeWidth={1} />
    </svg>
  );
}

export function StatusBar({ game, data, me, myTurn }: { game: GameState; data: GameData; me: ClanId; myTurn: boolean }) {
  const c = clanState(game, me);
  const h = harvestIncome(game, me, data);
  const u = upkeepBill(game, me, data);
  const season = currentSeason(game, data);
  const totals = clanUnitTotals(game, me);
  const pool = poolRemaining(game, me, data);
  const land = UNIT_TYPES.filter((t) => t !== 'ship').reduce((n, t) => n + totals[t], 0);
  const effects = activeEffects(game, data);
  // Will the rice last the winter? (Before the Harvest, count what it brings in.)
  const before = season === 'spring' || season === 'summer' || season === 'autumn';
  const riceShort = u.rice - (c.rice + (before ? h.rice : 0));
  const moneyShort = u.money - (c.money + (before ? h.money : 0));
  const kyoto = game.provinces[data.rules.game.kyoto]?.controller === me;
  return (
    <div className={`status-bar ${myTurn ? 'my-turn' : ''}`} style={{ borderColor: rgb(data.clans[me].color) }}>
      <div className="sb-clan" style={{ background: rgb(data.clans[me].color) }} title={data.clans[me].passiveText}>
        {data.clans[me].name}
      </div>
      <div className={`sb-res ${riceShort > 0 ? 'short' : ''}`} title={`Harvest (autumn): +${h.rice} rice${h.eventRice ? ` (event ${h.eventRice > 0 ? '+' : ''}${h.eventRice})` : ''}. Upkeep (winter): −${u.rice} rice for ${u.landUnits} land units.`}>
        <RiceIcon />
        <span className="sb-num">{c.rice}</span>
        <span className="sb-label">rice</span>
        <span className="sb-fore"><span className="up">+{h.rice}</span> harvest · <span className="down">−{u.rice}</span> upkeep{riceShort > 0 ? <b> · short {riceShort}!</b> : ''}</span>
      </div>
      <div className={`sb-res ${moneyShort > 0 ? 'short' : ''}`} title={`Harvest (autumn): +${h.money} money. Upkeep (winter): −${u.money} money for ${u.ships} ships.`}>
        <CoinIcon />
        <span className="sb-num">{c.money}</span>
        <span className="sb-label">money</span>
        <span className="sb-fore"><span className="up">+{h.money}</span> harvest · <span className="down">−{u.money}</span> upkeep{moneyShort > 0 ? <b> · short {moneyShort}!</b> : ''}</span>
      </div>
      <div className="sb-res" title={`To muster: ${UNIT_TYPES.filter((t) => t !== 'daimyo').map((t) => `${pool[t]} ${data.units[t].name.toLowerCase()}`).join(', ')}`}>
        <UnitIcon type="samurai" size={22} />
        <span className="sb-num">{land}</span>
        <span className="sb-label">army</span>
        <UnitIcon type="ship" size={20} />
        <span className="sb-num small">{totals.ship}</span>
        <span className="sb-fore">{UNIT_TYPES.filter((t) => t !== 'daimyo').reduce((n, t) => n + pool[t], 0)} left to muster</span>
      </div>
      <div className="sb-res" title="Provinces and castles you control">
        <span className="sb-emoji">🏯</span>
        <span className="sb-num">{controlledCastles(game, me, data).length}</span>
        <span className="sb-label">castles</span>
        <span className="sb-num small">{controlledProvinces(game, me).length}</span>
        <span className="sb-label">provinces{kyoto ? ' · 👑 Kyoto' : ''}</span>
      </div>
      {game.options.cards && (
        <div className="sb-res sb-cards">
          <span className="sb-num small">{c.hand.length}</span><span className="sb-label">cards</span>
          {c.upgrades.length > 0 && <UpgradeChips data={data} ids={c.upgrades} />}
        </div>
      )}
      <div className="sb-res sb-ally">
        <span className="sb-label">Ally</span>
        {c.ally ? <span className="sb-ally-name" style={{ background: rgb(data.clans[c.ally].color) }}>{data.clans[c.ally].name}</span> : <span className="muted">none</span>}
      </div>
      {effects.length > 0 && (
        <div className="sb-effects">
          <span className="sb-label">In effect</span>
          {effects.map((e) => (
            <span key={e.key + e.text} className={`sb-effect ${e.tone}`} title={`${e.source ? `${e.source}: ` : ''}${e.text}, ${e.until}.`}>
              {e.icon} {e.source && <b>{e.source}:</b>} {e.text}
            </span>
          ))}
        </div>
      )}
    </div>
  );
}
