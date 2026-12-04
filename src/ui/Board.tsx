// The board: map art, a canvas tinting provinces by controller and
// highlighting targets, and an SVG layer with unit stacks and castle levels.

import { useEffect, useMemo, useRef, useState } from 'react';
import { NEUTRAL, UNIT_TYPES, type Force, type GameData, type GameState, type Owner } from '../engine';
import { UNIT_LETTER, placeName, rgb } from './logic';
import { loadMask, paintOverlay, regionAt, regionCode, type Region, type RegionMask } from './mask';

export type Highlight = 'selected' | 'move' | 'attack' | 'option';

const HIGHLIGHT_RGBA: Record<Highlight, [number, number, number, number]> = {
  selected: [255, 214, 92, 150],
  move: [255, 255, 255, 130],
  attack: [230, 60, 50, 150],
  option: [120, 200, 255, 140],
};

const NEUTRAL_COLOR: [number, number, number] = [120, 112, 96];

interface Props {
  game: GameState;
  data: GameData;
  highlights: Map<string, Highlight>;
  onRegionClick: (r: Region) => void;
}

export function Board({ game, data, highlights, onRegionClick }: Props) {
  const { board } = data.map;
  const [mask, setMask] = useState<RegionMask | null>(null);
  const [hover, setHover] = useState<{ region: Region; x: number; y: number } | null>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const wrapRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    loadMask(`./${board.regionMask}`).then(setMask, (e) => console.error('Could not load the region mask', e));
  }, [board.regionMask]);

  // Region tints: controller colour, then highlights on top, then hover.
  const controllerKey = useMemo(
    () => data.map.provinces.map((p) => game.provinces[p.id]?.controller ?? '-').join(','),
    [game.provinces, data.map.provinces],
  );
  const highlightKey = [...highlights.entries()].map(([k, v]) => `${k}:${v}`).join(',');
  const hoverKey = hover ? `${hover.region.kind}:${hover.region.id}` : '';

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!mask || !canvas) return;
    const ctx = canvas.getContext('2d') as CanvasRenderingContext2D;
    const img = ctx.createImageData(mask.width, mask.height);
    const byCode = new Map<number, [number, number, number, number]>();
    for (const p of data.map.provinces) {
      const c = game.provinces[p.id]?.controller;
      if (c && c !== NEUTRAL) {
        const [r, g, b] = data.clans[c].color;
        byCode.set(regionCode(data, { kind: 'province', id: p.id }), [r, g, b, 95]);
      }
    }
    for (const [id, h] of highlights) {
      const kind = data.provinceById[id] ? 'province' : 'sea';
      byCode.set(regionCode(data, { kind, id }), HIGHLIGHT_RGBA[h]);
    }
    if (hover) {
      const code = regionCode(data, hover.region);
      const cur = byCode.get(code);
      byCode.set(code, cur ? [Math.min(255, cur[0] + 30), Math.min(255, cur[1] + 30), Math.min(255, cur[2] + 30), Math.min(255, cur[3] + 50)] : [255, 255, 255, 60]);
    }
    paintOverlay(mask, img.data, (code) => byCode.get(code) ?? null);
    ctx.putImageData(img, 0, 0);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mask, controllerKey, highlightKey, hoverKey]);

  function toBoard(e: React.MouseEvent): { x: number; y: number } {
    const rect = (wrapRef.current as HTMLDivElement).getBoundingClientRect();
    return { x: ((e.clientX - rect.left) * board.width) / rect.width, y: ((e.clientY - rect.top) * board.height) / rect.height };
  }

  function onMove(e: React.MouseEvent) {
    if (!mask) return;
    const { x, y } = toBoard(e);
    const region = regionAt(mask, data, x, y);
    const rect = (wrapRef.current as HTMLDivElement).getBoundingClientRect();
    if (!region) return setHover(null);
    setHover({ region, x: e.clientX - rect.left, y: e.clientY - rect.top });
  }

  function onClick(e: React.MouseEvent) {
    if (!mask) return;
    const { x, y } = toBoard(e);
    const region = regionAt(mask, data, x, y);
    if (region) onRegionClick(region);
  }

  return (
    <div className="board" ref={wrapRef} onMouseMove={onMove} onMouseLeave={() => setHover(null)} onClick={onClick}
      style={{ aspectRatio: `${board.width} / ${board.height}`, cursor: hover ? 'pointer' : 'default' }}>
      <img src={`./${board.image}`} alt="Map of Sengoku Japan" draggable={false} />
      <canvas ref={canvasRef} width={board.width} height={board.height} />
      <svg viewBox={`0 0 ${board.width} ${board.height}`}>
        {data.map.provinces.map((p) => (
          <Stacks key={p.id} game={game} data={data} location={p.id} x={p.anchor[0]} y={p.anchor[1] + 32}
            fortify={p.castle ? (game.provinces[p.id]?.fortify ?? 0) : 0} />
        ))}
        {data.map.seaZones.map((z) => (
          <Stacks key={z.id} game={game} data={data} location={z.id} x={z.anchor[0]} y={z.anchor[1] + 52} fortify={0} />
        ))}
        {game.battle && <BattleMarker data={data} location={game.battle.location} />}
      </svg>
      {!mask && <div className="board-loading">Loading map…</div>}
      {hover && <Tooltip game={game} data={data} region={hover.region} x={hover.x} y={hover.y} />}
    </div>
  );
}

function ownerColor(data: GameData, owner: Owner): string {
  return rgb(owner === NEUTRAL ? NEUTRAL_COLOR : data.clans[owner].color);
}

function forceText(units: Force['ready']): string {
  return UNIT_TYPES.filter((t) => (units[t] ?? 0) > 0)
    .map((t) => (t === 'daimyo' ? UNIT_LETTER[t] : `${UNIT_LETTER[t]}${units[t]}`))
    .join(' ');
}

function Stacks({ game, data, location, x, y, fortify }: { game: GameState; data: GameData; location: string; x: number; y: number; fortify: number }) {
  const forces = (game.provinces[location] ?? game.seaZones[location])?.forces ?? {};
  const rows: { owner: Owner; text: string; routed: boolean }[] = [];
  for (const [owner, f] of Object.entries(forces) as [Owner, Force][]) {
    const ready = forceText(f.ready);
    const routed = forceText(f.routed);
    if (ready) rows.push({ owner, text: ready, routed: false });
    if (routed) rows.push({ owner, text: routed, routed: true });
  }
  const ROW = 24;
  const top = y - ((rows.length - 1) * ROW) / 2;
  return (
    <g className="stacks" pointerEvents="none">
      {fortify > 0 && (
        <g transform={`translate(${x - 14 - Math.max(30, (rows[0]?.text.length ?? 0) * 6.5)}, ${top})`}>
          <rect x={-11} y={-11} width={22} height={22} rx={3} className="fortify" />
          <text x={0} y={5} textAnchor="middle" className="fortify-text">{fortify}</text>
        </g>
      )}
      {rows.map((r, i) => {
        const w = Math.max(30, r.text.length * 13 + 14);
        return (
          <g key={i} transform={`translate(${x}, ${top + i * ROW})`} opacity={r.routed ? 0.55 : 1}>
            <rect x={-w / 2} y={-11} width={w} height={22} rx={11} fill={ownerColor(data, r.owner)} stroke="#fff" strokeWidth={2}
              strokeDasharray={r.routed ? '4 3' : undefined} />
            <text x={0} y={6} textAnchor="middle" className="stack-text">{r.routed ? `↯ ${r.text}` : r.text}</text>
          </g>
        );
      })}
    </g>
  );
}

function BattleMarker({ data, location }: { data: GameData; location: string }) {
  const a = data.provinceById[location]?.anchor ?? data.seaZoneById[location]?.anchor;
  if (!a) return null;
  return (
    <g transform={`translate(${a[0]}, ${a[1] - 30})`} pointerEvents="none">
      <circle r={20} className="battle-marker" />
      <text y={8} textAnchor="middle" fontSize={24}>⚔</text>
    </g>
  );
}

function Tooltip({ game, data, region, x, y }: { game: GameState; data: GameData; region: Region; x: number; y: number }) {
  const lines: string[] = [];
  if (region.kind === 'province') {
    const p = data.provinceById[region.id]!;
    const st = game.provinces[region.id]!;
    lines.push(`${p.region} · ${p.type === 'both' ? 'rice & money' : p.type}: +${p.rice} rice, +${p.money} money`);
    if (p.castle) lines.push(`Castle, fortify ${st.fortify}`);
    if (p.port) lines.push(`Port on ${p.port}`);
    if (!p.neighbors.length) lines.push('Island: reachable only by sea');
    const c = st.controller;
    lines.push(`Controlled by ${c === null ? 'nobody' : c === NEUTRAL ? 'neutral garrison' : data.clans[c].name}`);
  } else {
    const z = data.seaZoneById[region.id]!;
    if (z.openOcean) lines.push('Open ocean: no coast, no trade');
    if (z.trade) lines.push(`Trade zone (${z.trade})`);
  }
  const forces = (game.provinces[region.id] ?? game.seaZones[region.id])?.forces ?? {};
  for (const [owner, f] of Object.entries(forces) as [Owner, Force][]) {
    const who = owner === NEUTRAL ? 'Neutral' : data.clans[owner].name;
    const r = forceText(f.ready);
    const rt = forceText(f.routed);
    lines.push(`${who}: ${[r, rt && `routed ${rt}`].filter(Boolean).join('; ')}`);
  }
  return (
    <div className="tooltip" style={{ left: x + 16, top: y + 16 }}>
      <strong>{placeName(data, region.id)}</strong>
      {lines.map((l, i) => (
        <div key={i}>{l}</div>
      ))}
    </div>
  );
}
