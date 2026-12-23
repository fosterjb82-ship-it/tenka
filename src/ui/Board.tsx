// The board: map art, a canvas tinting provinces by controller and
// highlighting targets, and an SVG layer with unit stacks and castle levels.

import { useEffect, useMemo, useRef, useState } from 'react';
import { NEUTRAL, UNIT_TYPES, type Force, type GameData, type GameState, type Owner, type UnitType } from '../engine';
import { placeName, rgb } from './logic';
import { UnitGlyph } from './UnitIcon';
import { loadMask, paintOverlay, regionAt, regionCode, type Region, type RegionMask } from './mask';
import { LegendDetail, ProvinceDetail, StackDetail } from './Details';
import { hoverDetail } from './Hover';

export type Highlight = 'selected' | 'move' | 'attack' | 'option' | 'watch';

/** An arrow drawn on the map from one place to another (another clan's move). */
export interface MapArrow {
  from: string;
  to: string;
  color: string;
}

const HIGHLIGHT_RGBA: Record<Highlight, [number, number, number, number]> = {
  selected: [255, 214, 92, 150],
  move: [255, 255, 255, 130],
  attack: [230, 60, 50, 150],
  option: [120, 200, 255, 140],
  watch: [255, 170, 60, 140],
};

const NEUTRAL_COLOR: [number, number, number] = [120, 112, 96];

interface Props {
  game: GameState;
  data: GameData;
  highlights: Map<string, Highlight>;
  onRegionClick: (r: Region) => void;
  arrows?: MapArrow[];
  /** Where a battle is being fought, or was just fought (its result is on screen). */
  battleAt?: string | null;
}

const MIN_ZOOM = 1;
const MAX_ZOOM = 5;

interface View {
  s: number;
  x: number;
  y: number;
}

/** Keep the zoomed map covering the frame (no empty edges). */
export function clampView(v: View, w: number, h: number): View {
  const s = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, v.s));
  return { s, x: Math.min(0, Math.max(w - w * s, v.x)), y: Math.min(0, Math.max(h - h * s, v.y)) };
}

/** Zoom by `factor` keeping the frame point (cx, cy) still. */
export function zoomAt(v: View, factor: number, cx: number, cy: number, w: number, h: number): View {
  const s = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, v.s * factor));
  const k = s / v.s;
  return clampView({ s, x: cx - (cx - v.x) * k, y: cy - (cy - v.y) * k }, w, h);
}

export function Board({ game, data, highlights, onRegionClick, arrows = [], battleAt }: Props) {
  const { board } = data.map;
  const [mask, setMask] = useState<RegionMask | null>(null);
  const [hover, setHover] = useState<{ region: Region; x: number; y: number } | null>(null);
  const [view, setView] = useState<View>({ s: 1, x: 0, y: 0 });
  const [legend, setLegend] = useState(false);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const wrapRef = useRef<HTMLDivElement>(null);
  const layerRef = useRef<HTMLDivElement>(null);
  const gameRef = useRef(game);
  gameRef.current = game;
  // Pointer drags pan the map; a drag is not a click.
  const drag = useRef<{ id: number; x: number; y: number; vx: number; vy: number; moved: boolean } | null>(null);
  const dragged = useRef(false);
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const pinch = useRef<{ d: number; v: View } | null>(null);

  useEffect(() => {
    loadMask(`./${board.regionMask}`).then(setMask, (e) => console.error('Could not load the region mask', e));
  }, [board.regionMask]);

  const frame = () => (wrapRef.current as HTMLDivElement).getBoundingClientRect();
  const zoomBy = (factor: number, cx?: number, cy?: number) => {
    const r = frame();
    setView((v) => zoomAt(v, factor, cx ?? r.width / 2, cy ?? r.height / 2, r.width, r.height));
  };

  // Mouse wheel / trackpad zoom at the cursor (a native listener, so the page doesn't scroll).
  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      hoverDetail.leave();
      const r = el.getBoundingClientRect();
      const delta = e.deltaMode === 1 ? e.deltaY * 16 : e.deltaY;
      setView((v) => zoomAt(v, Math.exp(-delta * 0.0015), e.clientX - r.left, e.clientY - r.top, r.width, r.height));
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, []);

  // Keyboard: + and - zoom, 0 resets (not while typing in a field).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA' || e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.key === '+' || e.key === '=') zoomBy(1.4);
      else if (e.key === '-' || e.key === '_') zoomBy(1 / 1.4);
      else if (e.key === '0') setView({ s: 1, x: 0, y: 0 });
      else if (e.key === 'l' || e.key === 'L') setLegend((v) => !v);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  // Keep the view valid when the frame is resized.
  useEffect(() => {
    const el = wrapRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(() => {
      const r = el.getBoundingClientRect();
      setView((v) => clampView(v, r.width, r.height));
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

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

  /** Pointer position in board pixels (the layer's box already includes the zoom). */
  function toBoard(e: { clientX: number; clientY: number }): { x: number; y: number } {
    const rect = (layerRef.current as HTMLDivElement).getBoundingClientRect();
    return { x: ((e.clientX - rect.left) * board.width) / rect.width, y: ((e.clientY - rect.top) * board.height) / rect.height };
  }

  function onPointerDown(e: React.PointerEvent) {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    dragged.current = false;
    if (pointers.current.size === 2) {
      const [a, b] = [...pointers.current.values()] as [{ x: number; y: number }, { x: number; y: number }];
      pinch.current = { d: Math.hypot(a.x - b.x, a.y - b.y), v: view };
      drag.current = null;
      return;
    }
    drag.current = { id: e.pointerId, x: e.clientX, y: e.clientY, vx: view.x, vy: view.y, moved: false };
  }

  function onPointerMove(e: React.PointerEvent) {
    if (pointers.current.has(e.pointerId)) pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pinch.current && pointers.current.size === 2) {
      const [a, b] = [...pointers.current.values()] as [{ x: number; y: number }, { x: number; y: number }];
      const r = frame();
      const d = Math.hypot(a.x - b.x, a.y - b.y);
      const p0 = pinch.current;
      setView(zoomAt(p0.v, d / p0.d, (a.x + b.x) / 2 - r.left, (a.y + b.y) / 2 - r.top, r.width, r.height));
      dragged.current = true;
      return;
    }
    const dr = drag.current;
    if (dr && dr.id === e.pointerId) {
      const dx = e.clientX - dr.x;
      const dy = e.clientY - dr.y;
      if (!dr.moved && Math.hypot(dx, dy) > 5 && view.s > 1) {
        dr.moved = true;
        dragged.current = true;
        (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
        hoverDetail.leave();
        setHover(null);
      }
      if (dr.moved) {
        const r = frame();
        setView((v) => clampView({ ...v, x: dr.vx + dx, y: dr.vy + dy }, r.width, r.height));
        return;
      }
    }
    onHover(e);
  }

  function onPointerUp(e: React.PointerEvent) {
    pointers.current.delete(e.pointerId);
    if (pointers.current.size < 2) pinch.current = null;
    if (drag.current?.id === e.pointerId) drag.current = null;
  }

  function onHover(e: React.PointerEvent) {
    if (!mask || e.pointerType === 'touch') return;
    const { x, y } = toBoard(e);
    const region = regionAt(mask, data, x, y);
    const rect = frame();
    // A unit stack under the pointer shows that army; otherwise the province or sea.
    const chip = (e.target as Element).closest?.('[data-stack]')?.getAttribute('data-stack');
    const [lx0, ly0, lx1, ly1] = board.legend.box;
    const onLegend = x >= lx0 && x <= lx1 && y >= ly0 && y <= ly1;
    if (onLegend) {
      hoverDetail.enter('legend', () => <LegendDetail data={data} />, e.clientX, e.clientY);
      hoverDetail.move(e.clientX, e.clientY);
      return setHover(null);
    }
    if (chip) {
      const [loc, owner] = chip.split('|') as [string, Owner];
      hoverDetail.enter(`stack:${chip}`, () => <StackDetail game={gameRef.current} data={data} location={loc} owner={owner} />, e.clientX, e.clientY);
    } else if (region) {
      hoverDetail.enter(`region:${region.id}`, () => <ProvinceDetail game={gameRef.current} data={data} id={region.id} />, e.clientX, e.clientY);
    } else {
      hoverDetail.leave();
    }
    hoverDetail.move(e.clientX, e.clientY);
    if (!region) return setHover(null);
    setHover({ region, x: e.clientX - rect.left, y: e.clientY - rect.top });
  }

  function onClick(e: React.MouseEvent) {
    if (!mask) return;
    if (dragged.current) {
      dragged.current = false;
      return;
    }
    const { x, y } = toBoard(e);
    const region = regionAt(mask, data, x, y);
    if (region) onRegionClick(region);
  }

  const zoomed = view.s > 1.001;
  return (
    <div className={`board ${zoomed ? 'zoomed' : ''}`} ref={wrapRef}
      onPointerDown={onPointerDown} onPointerMove={onPointerMove} onPointerUp={onPointerUp} onPointerCancel={onPointerUp}
      onPointerLeave={() => { setHover(null); hoverDetail.leave(); }} onClick={onClick}
      style={{ aspectRatio: `${board.width} / ${board.height}`, cursor: drag.current?.moved ? 'grabbing' : hover ? 'pointer' : zoomed ? 'grab' : 'default' }}>
      <div className="board-layer" ref={layerRef} style={{ transform: `translate(${view.x}px, ${view.y}px) scale(${view.s})` }}>
        <img src={`./${board.image}`} alt="Map of Sengoku Japan" draggable={false} />
        <canvas ref={canvasRef} width={board.width} height={board.height} />
        <svg viewBox={`0 0 ${board.width} ${board.height}`}>
          {data.map.provinces.map((p) => (
            <Stacks key={p.id} game={game} data={data} location={p.id} x={p.anchor[0]} y={p.anchor[1] + 32}
              fortify={p.castle ? (game.provinces[p.id]?.fortify ?? 0) : 0} />
          ))}
          {data.map.seaZones.map((z) => (
            <Stacks key={z.id} game={game} data={data} location={z.id} x={z.anchor[0]} y={z.anchor[1]} fortify={0} />
          ))}
          {arrows.map((a, i) => <Arrow key={`${a.from}-${a.to}-${i}`} data={data} arrow={a} />)}
          {(battleAt ?? game.battle?.location) && <BattleMarker data={data} location={(battleAt ?? game.battle?.location)!} />}
        </svg>
      </div>
      {!mask && <div className="board-loading">Loading map…</div>}
      {hover && !drag.current?.moved && <div className="board-label" style={{ left: hover.x + 14, top: hover.y + 10 }}>{placeName(data, hover.region.id)}</div>}
      <div className="zoom-controls" onClick={(e) => e.stopPropagation()} onPointerDown={(e) => e.stopPropagation()}>
        <button title="Zoom in (+ or mouse wheel)" onClick={() => zoomBy(1.4)} disabled={view.s >= MAX_ZOOM}>+</button>
        <button title="Zoom out (−)" onClick={() => zoomBy(1 / 1.4)} disabled={!zoomed}>−</button>
        <button title="Show the whole map (0)" onClick={() => setView({ s: 1, x: 0, y: 0 })} disabled={!zoomed}>⤢</button>
        <button title="Legend (L)" className={legend ? 'on' : ''} onClick={() => setLegend((v) => !v)}>?</button>
      </div>
      {legend && (
        <div className="legend-panel" onClick={(e) => e.stopPropagation()} onPointerDown={(e) => e.stopPropagation()}
          onPointerMove={(e) => { e.stopPropagation(); setHover(null); hoverDetail.leave(); }} onWheel={(e) => e.stopPropagation()}>
          <button className="legend-close" title="Close (L)" onClick={() => setLegend(false)}>×</button>
          <LegendDetail data={data} />
        </div>
      )}
      {zoomed && <div className="zoom-level small">{Math.round(view.s * 100)}% · drag to pan</div>}
    </div>
  );
}

function ownerColor(data: GameData, owner: Owner): string {
  return rgb(owner === NEUTRAL ? NEUTRAL_COLOR : data.clans[owner].color);
}

const ICON = 18;
const DIGIT = 10;

/** The icon+count items of a chip, and its width. */
function chipItems(units: Force['ready']): { items: { type: UnitType; n: number }[]; width: number } {
  const items = UNIT_TYPES.filter((t) => (units[t] ?? 0) > 0).map((t) => ({ type: t, n: units[t] ?? 0 }));
  const width = items.reduce((w, it) => w + ICON + (it.type === 'daimyo' ? 0 : String(it.n).length * DIGIT + 1) + 4, 0) - 4;
  return { items, width };
}

function Stacks({ game, data, location, x, y, fortify }: { game: GameState; data: GameData; location: string; x: number; y: number; fortify: number }) {
  const forces = (game.provinces[location] ?? game.seaZones[location])?.forces ?? {};
  const rows: { owner: Owner; units: Force['ready']; routed: boolean }[] = [];
  for (const [owner, f] of Object.entries(forces) as [Owner, Force][]) {
    if (UNIT_TYPES.some((t) => (f.ready[t] ?? 0) > 0)) rows.push({ owner, units: f.ready, routed: false });
    if (UNIT_TYPES.some((t) => (f.routed[t] ?? 0) > 0)) rows.push({ owner, units: f.routed, routed: true });
  }
  const ROW = 27;
  const top = y - ((rows.length - 1) * ROW) / 2;
  const chips = rows.map((r) => ({ ...r, ...chipItems(r.units) }));
  const pad = 9;
  const widest = chips[0] ? Math.max(30, chips[0].width + 2 * pad + (chips[0].routed ? 14 : 0)) : 30;
  return (
    <g className="stacks" pointerEvents="none">
      {fortify > 0 && (
        <g transform={`translate(${x - widest / 2 - 15}, ${top})`}>
          <rect x={-11} y={-11} width={22} height={22} rx={3} className="fortify" />
          <text x={0} y={5} textAnchor="middle" className="fortify-text">{fortify}</text>
        </g>
      )}
      {chips.map((r, i) => {
        const w = Math.max(30, r.width + 2 * pad + (r.routed ? 14 : 0));
        let cx = -w / 2 + pad + (r.routed ? 14 : 0);
        return (
          <g key={i} transform={`translate(${x}, ${top + i * ROW})`} opacity={r.routed ? 0.6 : 1} data-stack={`${location}|${r.owner}`} className="stack-chip">
            <rect x={-w / 2} y={-12.5} width={w} height={25} rx={12.5} fill={ownerColor(data, r.owner)} stroke="#fff" strokeWidth={2}
              strokeDasharray={r.routed ? '4 3' : undefined} />
            {r.routed && <text x={-w / 2 + pad + 5} y={6} textAnchor="middle" className="stack-text">↯</text>}
            <g className="stack-icons">
              {r.items.map((it) => {
                const at = cx;
                cx += ICON + (it.type === 'daimyo' ? 0 : String(it.n).length * DIGIT + 1) + 4;
                return (
                  <g key={it.type}>
                    <UnitGlyph type={it.type} x={at} y={-ICON / 2} size={ICON} />
                    {it.type !== 'daimyo' && <text x={at + ICON + 1} y={6} className="stack-text">{it.n}</text>}
                  </g>
                );
              })}
            </g>
          </g>
        );
      })}
    </g>
  );
}

function anchorOf(data: GameData, id: string): [number, number] | null {
  const p = data.provinceById[id];
  if (p) return [p.anchor[0], p.anchor[1]];
  const z = data.seaZoneById[id];
  return z ? [z.anchor[0], z.anchor[1]] : null;
}

/** A curved arrow between two places, in the moving clan's colour. */
function Arrow({ data, arrow }: { data: GameData; arrow: MapArrow }) {
  const a = anchorOf(data, arrow.from);
  const b = anchorOf(data, arrow.to);
  if (!a || !b) return null;
  const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
  const len = Math.hypot(dx, dy) || 1;
  // Stop short of the anchors so the unit chips stay readable; bow the line a little.
  const [ux, uy] = [dx / len, dy / len];
  const start = [a[0] + ux * 24, a[1] + uy * 24];
  const end = [b[0] - ux * 30, b[1] - uy * 30];
  const mid = [(start[0]! + end[0]!) / 2 - uy * len * 0.18, (start[1]! + end[1]!) / 2 + ux * len * 0.18];
  const d = `M${start[0]} ${start[1]} Q${mid[0]} ${mid[1]} ${end[0]} ${end[1]}`;
  // Arrowhead along the curve's end tangent.
  const [tx, ty] = [end[0]! - mid[0]!, end[1]! - mid[1]!];
  const tl = Math.hypot(tx, ty) || 1;
  const [hx, hy] = [tx / tl, ty / tl];
  const head = `M${end[0]! + hx * 16} ${end[1]! + hy * 16} L${end[0]! - hy * 11} ${end[1]! + hx * 11} L${end[0]! + hy * 11} ${end[1]! - hx * 11} Z`;
  return (
    <g className="move-arrow" pointerEvents="none">
      <path d={d} fill="none" stroke="#fff" strokeWidth={11} strokeLinecap="round" opacity={0.9} />
      <path d={d} fill="none" stroke={arrow.color} strokeWidth={6} strokeLinecap="round" className="arrow-line" />
      <path d={head} fill={arrow.color} stroke="#fff" strokeWidth={2.5} />
    </g>
  );
}

/** Crossed swords over the place being fought over, with a pulsing ring. */
function BattleMarker({ data, location }: { data: GameData; location: string }) {
  const a = data.provinceById[location]?.anchor ?? data.seaZoneById[location]?.anchor;
  if (!a) return null;
  const sword = (
    <g>
      <path d="M-3 -30 L3 -30 L3 10 L-3 10 Z" fill="#e8e6e0" stroke="#2a2320" strokeWidth={1.5} />
      <path d="M-3 -30 L0 -36 L3 -30 Z" fill="#e8e6e0" stroke="#2a2320" strokeWidth={1.5} />
      <rect x={-11} y={10} width={22} height={5} rx={2} fill="#d4a636" stroke="#2a2320" strokeWidth={1.5} />
      <rect x={-3.5} y={15} width={7} height={14} rx={2} fill="#3a2a20" stroke="#2a2320" strokeWidth={1} />
    </g>
  );
  return (
    <g transform={`translate(${a[0]}, ${a[1] - 34})`} pointerEvents="none" className="battle-mark">
      <circle r={46} className="battle-ring" />
      <circle r={34} className="battle-marker" />
      <g transform="rotate(40)">{sword}</g>
      <g transform="rotate(-40)">{sword}</g>
    </g>
  );
}
