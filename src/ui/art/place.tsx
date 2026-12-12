// The picture on a province (or sea zone) tile, built from what the place is
// right now: its land (rice paddies, a market town, mountains, coast), its
// castle and walls, Kyoto's temples, and the troops and fleets standing there
// under their clans' banners.

import type { ReactNode } from 'react';
import { currentSeason, NEUTRAL, UNIT_TYPES, type Force, type GameData, type GameState, type Owner, type UnitType } from '../../engine';
import { rgb } from '../logic';
import {
  Banner, Castle, Clouds, Coins, Field, Fuji, Ground, Gunner, Horseman, House, Lord, Mountains, Paddies, Pagoda, Pine, Samurai, Scene, Sea,
  Ship, Sky, SnowFall, Spearman, StoneWall, Torii, type SkyKind,
} from './motifs';

const SEASON_SKY: Record<string, SkyKind> = { spring: 'dawn', summer: 'day', autumn: 'dusk', winter: 'snow' };
const NEUTRAL_RGB = '#787060';

function ownerColor(data: GameData, o: Owner): string {
  return o === NEUTRAL ? NEUTRAL_RGB : rgb(data.clans[o].color);
}

/** One figure for a unit type. */
function Figure({ type, x, y, s, c }: { type: UnitType; x: number; y: number; s: number; c: string }) {
  switch (type) {
    case 'daimyo': return <Lord x={x} y={y} s={s * 0.95} c={c} />;
    case 'samurai': return <Samurai x={x} y={y} s={s} c={c} />;
    case 'cavalry': return <Horseman x={x} y={y} s={s * 0.9} c={c} />;
    case 'arquebusier': return <Gunner x={x} y={y} s={s} />;
    case 'ship': return <Ship x={x} y={y} s={s * 0.7} flag={c} />;
    default: return <Spearman x={x} y={y} s={s} />;
  }
}

/** The troops: one group per owner, a figure per unit type (most important first), with the owner's banner. */
function Troops({ data, forces, sea }: { data: GameData; forces: [Owner, Force][]; sea: boolean }) {
  const groups = forces
    .map(([o, f]) => ({ o, types: UNIT_TYPES.filter((t) => (f.ready[t] ?? 0) > 0 && (sea ? t === 'ship' : t !== 'ship')), routed: UNIT_TYPES.some((t) => (f.routed[t] ?? 0) > 0) }))
    .filter((g) => g.types.length || g.routed);
  if (!groups.length) return null;
  const slot = 150 / groups.length;
  const out: ReactNode[] = [];
  groups.forEach((g, gi) => {
    const x0 = 8 + gi * slot;
    const c = ownerColor(data, g.o);
    const flip = gi > 0 && gi === groups.length - 1;
    out.push(<Banner key={`b${gi}`} x={flip ? x0 + slot - 6 : x0 + 2} y={86} s={0.9} c={c} flip={flip} />);
    const shown = g.types.slice(0, Math.max(1, Math.floor((slot - 12) / 14)));
    shown.forEach((t, i) => {
      const x = flip ? x0 + slot - 18 - i * 15 : x0 + 14 + i * 15;
      out.push(<Figure key={`${gi}-${t}`} type={t} x={x} y={sea ? 82 : 88} s={sea ? 1.1 : 0.95} c={c} />);
    });
    if (!g.types.length && g.routed) out.push(<g key={`r${gi}`} opacity={0.45}><Spearman x={x0 + 14} y={88} s={0.9} flip={flip} /></g>);
  });
  return <>{out}</>;
}

export function PlaceArt({ game, data, id }: { game: GameState; data: GameData; id: string }) {
  const season = currentSeason(game, data);
  const sky = SEASON_SKY[season] ?? 'day';
  const p = data.provinceById[id];
  const st = game.provinces[id] ?? game.seaZones[id];
  const forces = Object.entries(st?.forces ?? {}) as [Owner, Force][];
  const k = `place-${id}`;
  if (!p) {
    // A sea zone: open water, a strip of coast if it has one, its fleets.
    const z = data.seaZoneById[id];
    return (
      <Scene title={z?.name} className="place-art">
        <Sky kind={sky} id={k} /><Clouds />
        {z && z.coastalProvinces.length > 0 && <path d="M0 50 Q30 40 60 48 Q90 52 120 44 L160 46 L160 54 L0 58 Z" fill="#8c9a6a" />}
        <Sea y={54} c={z?.openOcean ? '#244c6a' : '#2f5d7c'} />
        {season === 'winter' && <SnowFall />}
        <Troops data={data} forces={forces} sea />
      </Scene>
    );
  }
  const kyoto = id === data.rules.game.kyoto;
  const fort = game.provinces[id]?.fortify ?? 0;
  const ctrl = game.provinces[id]?.controller;
  const coastSide = p.seaZones.length > 0;
  const mountains = ['kai', 'shinano', 'mino', 'kozuke', 'etchu', 'dewa', 'mutsu', 'echigo', 'iwami', 'yamato'].includes(id);
  const land = p.type === 'rice' ? <Paddies y={68} /> : p.type === 'money' ? <Ground y={68} c="#b09a6a" /> : <Paddies y={68} c="#8fa458" />;
  return (
    <Scene title={p.name} className="place-art">
      <Sky kind={sky} id={k} /><Clouds y={14} />
      {(id === 'suruga' || id === 'kai' || id === 'sagami') ? <Fuji x={120} y={62} /> : <Mountains y={mountains ? 64 : 56} o={mountains ? 0.8 : 0.45} alt={mountains} />}
      {coastSide && <Sea y={58} />}
      {coastSide && <path d="M0 58 L104 58 Q114 62 112 70 L0 70 Z" fill="#8c7a55" />}
      {land}
      {p.type === 'money' || p.type === 'both' ? <><House x={124} y={70} s={1.1} /><House x={142} y={72} s={0.9} /><Coins x={136} y={80} n={2} s={0.7} /></> : <Field y={84} />}
      {p.port && <Ship x={coastSide ? 140 : 120} y={60} s={0.45} />}
      {kyoto && <><Pagoda x={34} y={70} s={0.9} /><Torii x={124} y={74} s={0.9} /></>}
      {!kyoto && !p.castle && <Pine x={30} y={70} s={1} />}
      {p.castle && <Castle x={kyoto ? 80 : 74} y={64} s={1.05} tiers={Math.min(4, 2 + fort)} />}
      {p.castle && fort > 0 && <StoneWall x={56} y={70} w={36} />}
      {ctrl && ctrl !== NEUTRAL && p.castle && <Banner x={kyoto ? 98 : 92} y={62} s={0.7} c={ownerColor(data, ctrl)} />}
      {season === 'winter' && <SnowFall />}
      <Troops data={data} forces={forces} sea={false} />
    </Scene>
  );
}
