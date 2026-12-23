// The battlefield: the two sides drawn facing each other, one figure per unit,
// each under its clan's colours (supporters marked by their own banners). Once
// the dice are settled, an animation plays out the result: the armies clash,
// the fallen drop, the routed flee, and the winner's banner is raised.

import { useState, type ReactNode } from 'react';
import {
  battleLineup, currentSeason, NEUTRAL, UNIT_TYPES, type Battle, type BattleForce, type GameData, type GameState, type Owner, type Side, type UnitType,
} from '../engine';
import { rgb } from './logic';
import {
  Banner, Castle, Clouds, Gunner, Horseman, INK, Lord, Mountains, Pagoda, Samurai, Sea, Ship, Sky, Smoke, SnowFall, Spearman, StoneWall,
  type SkyKind,
} from './art/motifs';

const VW = 320;
const VH = 150;
const MID = VW / 2;
/** Baselines of the three ranks, back to front, and their scale (farther is smaller). */
const RANKS = [
  { y: 108, s: 0.8 },
  { y: 124, s: 0.9 },
  { y: 141, s: 1 },
];
const SEASON_SKY: Record<string, SkyKind> = { spring: 'dawn', summer: 'day', autumn: 'dusk', winter: 'snow' };
/** Front to back: foot soldiers first, horse and lord behind. */
const ORDER: UnitType[] = ['ashigaru', 'samurai', 'arquebusier', 'cavalry', 'ship', 'daimyo'];
const NEUTRAL_RGB = '#7a7262';

export function ownerColour(data: GameData, o: Owner): string {
  return o === NEUTRAL ? NEUTRAL_RGB : rgb(data.clans[o].color);
}

type Fate = 'stand' | 'fall' | 'flee' | 'down';
interface Fig {
  key: string;
  owner: Owner;
  side: Side;
  unit: UnitType;
  x: number;
  y: number;
  s: number;
  fate: Fate;
  /** Already routed before the battle: sitting out, greyed. */
  idle: boolean;
  dim: boolean;
  /** Order in which the fallen drop (front first), for staggering. */
  n: number;
}

/** A unit figure facing the enemy, with a small back banner in its owner's colour. */
function UnitFigure({ f, colour }: { f: Fig; colour: string }) {
  const flip = f.side === 'defender';
  const dir = flip ? -1 : 1;
  const p = { x: f.x, y: f.y, s: f.s, flip };
  let body: ReactNode;
  switch (f.unit) {
    case 'daimyo': body = <Lord {...p} c={colour} />; break;
    case 'samurai': body = <Samurai {...p} />; break;
    case 'cavalry': body = <Horseman {...p} s={f.s * 0.85} c={colour} />; break;
    case 'arquebusier': body = <Gunner {...p} />; break;
    case 'ship': body = <Ship {...p} s={f.s * 0.8} flag={colour} />; break;
    default: body = <Spearman {...p} />;
  }
  // Foot soldiers carry a sashimono; horsemen and ships already fly a flag, and the lord wears his colours.
  const flag = f.unit === 'ashigaru' || f.unit === 'samurai' || f.unit === 'arquebusier';
  const top = f.unit === 'arquebusier' ? 20 : 26;
  return (
    <>
      {flag && (
        <g>
          <rect x={f.x - dir * 3.2 * f.s - 0.35} y={f.y - top * f.s} width={0.7} height={12 * f.s} fill={INK} />
          <rect x={dir > 0 ? f.x - 3.2 * f.s - 4 * f.s : f.x + 3.2 * f.s} y={f.y - top * f.s} width={4 * f.s} height={6.5 * f.s} fill={colour} stroke={INK} strokeWidth={0.3} />
        </g>
      )}
      {body}
    </>
  );
}

/** Counts of each unit type an owner lost and had routed in this battle. */
function fates(b: Battle, lineup: BattleForce[]) {
  const fall = new Map<string, number>();
  const flee = new Map<string, number>();
  const add = (m: Map<string, number>, o: Owner, u: UnitType, n: number) => m.set(`${o}|${u}`, (m.get(`${o}|${u}`) ?? 0) + n);
  if (b.fallen) for (const f of b.fallen) add(fall, f.owner, f.unit, f.count);
  else {
    // Older saves: losses per side only, put on each side's main force.
    for (const s of ['attacker', 'defender'] as Side[]) {
      const o = s === 'attacker' ? b.attacker : b.defender;
      for (const [u, n] of Object.entries(b.losses[s])) add(fall, o, u as UnitType, n ?? 0);
    }
  }
  for (const r of b.routed) add(flee, r.owner, r.unit, r.count);
  // A beaten army leaves the field, routed or not.
  if (b.outcome?.winner === 'defender') {
    const army = lineup.find((f) => f.side === 'attacker' && !f.support);
    for (const u of UNIT_TYPES) {
      const left = (army?.units[u] ?? 0) - (fall.get(`${b.attacker}|${u}`) ?? 0);
      const listed = flee.get(`${b.attacker}|${u}`) ?? 0;
      if (left > listed) add(flee, b.attacker, u, left - listed);
    }
  }
  return { fall, flee };
}

function layout(b: Battle, lineup: BattleForce[], done: boolean): { figs: Fig[]; banners: { side: Side; owner: Owner; x: number; support: boolean }[] } {
  const figs: Fig[] = [];
  const banners: { side: Side; owner: Owner; x: number; support: boolean }[] = [];
  const naval = b.kind === 'naval';
  const { fall, flee } = done ? fates(b, lineup) : { fall: new Map<string, number>(), flee: new Map<string, number>() };
  for (const side of ['attacker', 'defender'] as Side[]) {
    const forces = lineup.filter((f) => f.side === side).sort((x, y) => Number(x.support) - Number(y.support));
    const slots: { owner: Owner; unit: UnitType; idle: boolean; dim: boolean; force: number }[] = [];
    forces.forEach((f, fi) => {
      for (const u of ORDER) for (let i = 0; i < (f.units[u] ?? 0); i++) slots.push({ owner: f.owner, unit: u, idle: false, dim: f.silenced, force: fi });
      for (const u of ORDER) for (let i = 0; i < (f.routed[u] ?? 0); i++) slots.push({ owner: f.owner, unit: u, idle: true, dim: false, force: fi });
    });
    const rows = naval ? (slots.length <= 3 ? 1 : 2) : slots.length <= 4 ? 1 : slots.length <= 12 ? 2 : 3;
    const cols = Math.max(1, Math.ceil(slots.length / rows));
    const front = naval ? 36 : 30; // half the gap between the front lines
    const room = MID - front - 14;
    const gap = Math.min(naval ? 44 : 30, room / cols);
    const scale = Math.max(0.55, Math.min(naval ? 1.2 : 1.4, gap / (naval ? 34 : 17)));
    const dir = side === 'attacker' ? -1 : 1; // away from the centre
    const firstCol = new Map<number, number>();
    const lastCol = new Map<number, number>();
    slots.forEach((sl, i) => {
      const col = Math.floor(i / rows);
      const row = rows - 1 - (i % rows); // the front rank fills first
      const rank = naval ? [{ y: 116, s: 0.85 }, { y: 142, s: 1 }][row + 2 - rows]! : RANKS[row + (rows === 3 ? 0 : 3 - rows)]!;
      const x = MID + dir * (front + col * gap + (row % 2 ? gap * 0.4 : 0));
      if (!firstCol.has(sl.force)) firstCol.set(sl.force, x);
      lastCol.set(sl.force, x);
      figs.push({ key: `${side}-${i}`, owner: sl.owner, side, unit: sl.unit, x, y: rank.y, s: rank.s * scale, fate: sl.idle ? 'down' : 'stand', idle: sl.idle, dim: sl.dim, n: col });
    });
    forces.forEach((f, fi) => {
      if (f.owner === NEUTRAL && !f.support && !slots.some((s) => s.force === fi)) return;
      const x0 = firstCol.get(fi);
      const x1 = lastCol.get(fi);
      // The banner stands in the middle of its force, a little behind.
      if (x0 !== undefined && x1 !== undefined) banners.push({ side, owner: f.owner, x: (x0 + x1) / 2 + dir * gap * 0.3, support: f.support });
    });
  }
  // Give out the fates: the fallen from the front, the routed from what's left.
  for (const [m, fate] of [[fall, 'fall'], [flee, 'flee']] as const) {
    for (const [k, n] of m) {
      const [owner, unit] = k.split('|') as [Owner, UnitType];
      let left = n;
      for (const f of figs) {
        if (left <= 0) break;
        if (f.owner === owner && f.unit === unit && (f.fate === 'stand' || (fate === 'fall' && f.fate === 'down'))) {
          f.fate = fate;
          left--;
        }
      }
    }
  }
  return { figs, banners };
}

export function BattleField({ game, data, b }: { game: GameState; data: GameData; b: Battle }) {
  const [replay, setReplay] = useState(0);
  const lineup = b.lineup ?? battleLineup(game, data, b);
  const done = !!b.outcome;
  const { figs, banners } = layout(b, lineup, done);
  const naval = b.kind === 'naval';
  const p = data.provinceById[b.location];
  const fort = game.provinces[b.location]?.fortify ?? 0;
  const season = currentSeason(game, data);
  const skyId = `bf-${b.id}`;
  const winner = b.outcome ? (b.outcome.winner === 'attacker' ? b.attacker : b.defender) : null;
  const count = (f: BattleForce) => Object.values(f.units).reduce((a, c) => a + (c ?? 0), 0);
  const total = (side: Side) => lineup.filter((f) => f.side === side).reduce((n, f) => n + count(f), 0);
  const helping = (side: Side) => lineup.filter((f) => f.side === side && f.support).reduce((n, f) => n + count(f), 0);
  const name = (o: Owner) => (o === NEUTRAL ? 'Garrison' : data.clans[o].name);
  // Draw back ranks first so the front overlaps them.
  const ordered = [...figs].sort((x, y) => x.y - y.y);
  return (
    <div className={`battlefield ${done ? 'bf-done' : ''}`} key={replay}>
      <svg viewBox={`0 0 ${VW} ${VH}`} role="img" aria-label={`The battle at ${p?.name ?? data.seaZoneById[b.location]?.name ?? b.location}`}>
        <g transform="scale(2 1.6667)">
          <Sky kind={b.outcome && season !== 'winter' ? 'dusk' : SEASON_SKY[season] ?? 'day'} id={skyId} />
          <Clouds y={12} />
        </g>
        {naval ? (
          <g transform="scale(2 1.6667)"><Sea y={52} c="#2f5d7c" /></g>
        ) : (
          <>
            <g transform="scale(2 1.3)"><Mountains y={64} o={0.5} /></g>
            <path d={`M0 92 Q80 86 160 90 T${VW} 88 V${VH} H0 Z`} fill="#8c7a55" />
            <path d={`M0 104 Q100 98 200 103 T${VW} 100 V${VH} H0 Z`} fill="#7d6c49" opacity={0.6} />
          </>
        )}
        {p?.castle && (
          <g>
            <Castle x={VW - 30} y={94} s={1.5} tiers={Math.min(4, 2 + fort)} />
            {fort > 0 && <StoneWall x={VW - 66} y={98} w={64} />}
          </g>
        )}
        {b.location === data.rules.game.kyoto && <Pagoda x={VW - 70} y={92} s={1.1} />}
        {b.bySea && !naval && (
          <g>
            <path d={`M0 90 L46 90 Q58 104 40 ${VH} L0 ${VH} Z`} fill="#2f5d7c" />
            <Ship x={20} y={104} s={0.8} flag={ownerColour(data, b.attacker)} />
          </g>
        )}
        {season === 'winter' && <g transform="scale(2 1.6667)"><SnowFall /></g>}
        {banners.map((bn, i) => (
          <g key={`bn${i}`} className={`bf-banner bf-${bn.side}`}>
            <Banner x={bn.x} y={bn.support ? 104 : 102} s={bn.support ? 1.1 : 1.5} c={ownerColour(data, bn.owner)} />
          </g>
        ))}
        {ordered.map((f) => (
          <g key={f.key} className={`bf-side-${f.side}`}>
            <g
              className={`bf-fig bf-${f.fate} ${f.side === 'defender' ? 'bf-r' : 'bf-l'} ${f.dim ? 'bf-dim' : ''} ${f.unit === 'ship' ? 'bf-ship' : ''}`}
              style={{ animationDelay: f.fate === 'fall' ? `${1.2 + Math.min(f.n, 6) * 0.12}s` : undefined }}
            >
              <UnitFigure f={f} colour={ownerColour(data, f.owner)} />
            </g>
            {f.fate === 'fall' && <circle className="bf-burst" cx={f.x} cy={f.y - 12 * f.s} r={7 * f.s} style={{ animationDelay: `${1.2 + Math.min(f.n, 6) * 0.12}s` }} />}
          </g>
        ))}
        {done && (
          <g className="bf-smoke">
            <Smoke x={MID - 22} y={112} s={1.6} />
            <Smoke x={MID - 4} y={124} s={2} />
            <Smoke x={MID + 6} y={104} s={1.3} />
          </g>
        )}
        {(['attacker', 'defender'] as Side[]).map((side) => {
          const o = side === 'attacker' ? b.attacker : b.defender;
          const x = side === 'attacker' ? 6 : VW - 6;
          return (
            <g key={side} className="bf-tag">
              <rect x={side === 'attacker' ? x : x - 112} y={6} width={112} height={20} rx={3} fill="rgba(244,236,216,.92)" stroke={ownerColour(data, o)} strokeWidth={1.5} />
              <text x={side === 'attacker' ? x + 6 : x - 6} y={15} textAnchor={side === 'attacker' ? 'start' : 'end'} fontSize={8.5} fontWeight={700} fill={INK}>{name(o)}</text>
              <text x={side === 'attacker' ? x + 6 : x - 6} y={23.5} textAnchor={side === 'attacker' ? 'start' : 'end'} fontSize={7} fill={INK}>
                {side === 'attacker' ? 'Attacking' : 'Defending'} · {total(side)} unit{total(side) === 1 ? '' : 's'}{helping(side) ? ` (${helping(side)} support)` : ''}
              </text>
            </g>
          );
        })}
        {winner !== null && (
          <g className="bf-stamp">
            <rect x={MID - 70} y={34} width={140} height={26} rx={3} fill={ownerColour(data, winner)} stroke={INK} strokeWidth={1.2} />
            <text x={MID} y={52} textAnchor="middle" fontSize={13} fontWeight={700} fill="#fff">{name(winner)} wins</text>
          </g>
        )}
      </svg>
      {done && <button className="link bf-replay" onClick={() => setReplay((r) => r + 1)}>↻ Replay</button>}
    </div>
  );
}
