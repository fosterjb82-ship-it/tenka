// Little icons for each unit type, drawn as SVG in a 24×24 box with the
// current text colour, so they work on the map (white on clan colour) and in
// panels (ink on paper).
//
//   daimyo       kabuto helmet with a crescent crest
//   samurai      katana
//   ashigaru     jingasa (conical hat) and yari (spear)
//   cavalry      horse's head
//   arquebusier  tanegashima matchlock with smoke
//   ship         sail ship (atakebune)

import { Fragment, type ReactElement } from 'react';
import { UNIT_TYPES, type GameData, type UnitCounts, type UnitType } from '../engine';

const SHAPES: Record<UnitType, ReactElement> = {
  daimyo: (
    <>
      <path d="M4.5 2.5 C6.5 8 17.5 8 19.5 2.5 C16.5 5.6 7.5 5.6 4.5 2.5 Z" />
      <rect x="11.1" y="5.6" width="1.8" height="4" rx="0.5" />
      <path d="M5 15 C5 8.6 19 8.6 19 15 Z" />
      <path d="M2.5 15.6 H21.5 L19.6 18.4 H4.4 Z" />
      <path d="M4.6 19.3 H19.4 L18 21.8 H6 Z" />
    </>
  ),
  samurai: (
    <>
      <path d="M7.4 17 C11 12.4 15.6 7.6 21.6 2.4 C18.4 8.4 13.6 13.6 9.2 18.6 Z" />
      <ellipse cx="7.6" cy="17.9" rx="3" ry="1.3" transform="rotate(45 7.6 17.9)" />
      <path d="M6.6 18.2 L2.6 22.2" stroke="currentColor" strokeWidth="2.8" strokeLinecap="round" fill="none" />
    </>
  ),
  ashigaru: (
    <>
      <path d="M18.6 0.8 L20.2 4.8 L18.6 6.6 L17 4.8 Z" />
      <rect x="17.9" y="6" width="1.4" height="17" rx="0.6" />
      <path d="M1 13.2 Q8.6 5.2 16.6 13.2 Q8.8 15.4 1 13.2 Z" />
      <path d="M4.6 15.2 H13 L11.8 22.6 H5.8 Z" />
    </>
  ),
  cavalry: (
    <path fillRule="evenodd" d="M7.6 23 L8.8 16.6 C6.2 16.8 3.4 16.2 1.9 14.6 C1.1 13.6 1.5 12 2.8 11.8 C4.7 11.4 6.3 10.6 7.5 9.2 C8.5 6.6 10.1 4.4 12.3 3.4 L12.7 0.8 L14.4 2.9 L16.6 3.5 L16.1 4.7 L18.4 5.5 L17.7 6.7 L19.8 8 L19 9.1 L20.8 10.9 L20 12 L21.3 14.2 C21.5 17.4 20.9 20.3 19.9 23 Z M11.3 6.6 A1.05 1.05 0 1 0 11.31 6.6 Z" />
  ),
  arquebusier: (
    <>
      <path d="M4.2 12.4 L17.4 7 L18.3 9.3 L5.1 14.7 Z" />
      <path d="M16.2 7.9 L22.6 5.2 L23.4 9.6 L19.8 11.6 L17.1 10.2 Z" />
      <path d="M14.4 10.6 L15.4 13.4 L13.9 13.9 L13.2 11.1 Z" />
      <circle cx="3" cy="11" r="1.7" />
      <circle cx="1.6" cy="8.2" r="1.2" />
      <circle cx="3.9" cy="7.6" r="0.9" />
    </>
  ),
  ship: (
    <>
      <rect x="11.3" y="2" width="1.4" height="14" />
      <path d="M5.5 3.4 H18.5 V6.2 H5.5 Z M5.5 7.2 H18.5 V10 H5.5 Z M5.5 11 H18.5 V13.8 H5.5 Z" />
      <path d="M1.5 15.6 H22.5 L19.4 21 H4.6 Z" />
    </>
  ),
};

/** A unit icon for HTML (panels, menus, tooltips). */
export function UnitIcon({ type, size = 16, title, className = '' }: { type: UnitType; size?: number; title?: string; className?: string }) {
  return (
    <svg className={`unit-icon ${className}`} viewBox="0 0 24 24" width={size} height={size} fill="currentColor" role="img" aria-label={title ?? type}>
      {title && <title>{title}</title>}
      {SHAPES[type]}
    </svg>
  );
}

/** The same icon placed inside another SVG (the board), top-left at (x, y). */
export function UnitGlyph({ type, x, y, size }: { type: UnitType; x: number; y: number; size: number }) {
  return (
    <svg x={x} y={y} width={size} height={size} viewBox="0 0 24 24" fill="currentColor" overflow="visible">
      {SHAPES[type]}
    </svg>
  );
}

/** Units as icons with counts, e.g. ⛑ 1 ⚔ 2 for "1 daimyo, 2 samurai". Empty → `none`. */
export function UnitList({ data, units, none = 'none', size = 15 }: { data: GameData; units: UnitCounts; none?: string; size?: number }) {
  const types = UNIT_TYPES.filter((t) => (units[t] ?? 0) > 0);
  if (!types.length) return <span className="muted">{none}</span>;
  return (
    <span className="unit-list">
      {types.map((t) => (
        <Fragment key={t}>
          <span className="unit-count" title={`${units[t]} ${data.units[t].name.toLowerCase()}`}>
            <UnitIcon type={t} size={size} />{units[t]}
          </span>
        </Fragment>
      ))}
    </span>
  );
}
