// Ink-print motifs for the card, event and action artwork: skies, landscape
// layers and figures drawn as silhouettes in a 160×90 scene, in the manner of
// a woodblock print (flat colour, dark ink, a red sun).
//
// Every figure stands on its baseline at (x, y) and is about 24 units tall at
// scale 1, facing right; `flip` turns it to face left.

import type { ReactElement, ReactNode } from 'react';

export const W = 160;
export const H = 90;
export const INK = '#2a2320';
export const RED = '#b8322a';
export const GOLD = '#d4a636';
export const PAPER = '#f4ecd8';

type Fig = { x: number; y: number; s?: number; flip?: boolean; c?: string };

function at({ x, y, s = 1, flip }: Fig, body: ReactNode, fill = INK): ReactElement {
  return (
    <g transform={`translate(${x} ${y}) scale(${flip ? -s : s} ${s})`} fill={fill}>
      {body}
    </g>
  );
}

// ---- Skies and light ---------------------------------------------------------

export type SkyKind = 'dawn' | 'day' | 'dusk' | 'night' | 'storm' | 'snow' | 'gold' | 'mist' | 'blood' | 'green';
const SKIES: Record<SkyKind, [string, string]> = {
  dawn: ['#f3c98f', '#f6ead2'],
  day: ['#bcd8e2', '#f2ecdc'],
  dusk: ['#d98a5c', '#f0d2a4'],
  night: ['#18223a', '#3d4c70'],
  storm: ['#4d565f', '#8c969c'],
  snow: ['#d3dde3', '#f6f5f1'],
  gold: ['#ecc76a', '#f9eed0'],
  mist: ['#dcdcd2', '#f3f0e6'],
  blood: ['#8e2a22', '#e0875f'],
  green: ['#bcd3a6', '#f1eedb'],
};

export function Sky({ kind, id }: { kind: SkyKind; id: string }) {
  const [top, bottom] = SKIES[kind];
  return (
    <>
      <defs>
        <linearGradient id={`sky-${id}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor={top} />
          <stop offset="1" stopColor={bottom} />
        </linearGradient>
      </defs>
      <rect width={W} height={H} fill={`url(#sky-${id})`} />
    </>
  );
}

export const Sun = ({ x, y, r = 11, c = RED }: { x: number; y: number; r?: number; c?: string }) => <circle cx={x} cy={y} r={r} fill={c} opacity={0.92} />;

export const Moon = ({ x, y, r = 8 }: { x: number; y: number; r?: number }) => (
  <circle cx={x} cy={y} r={r} fill="#f4ecd0" />
);

export const Clouds = ({ y = 18, c = '#fff', o = 0.7 }: { y?: number; c?: string; o?: number }) => (
  <g fill={c} opacity={o}>
    <path d={`M8 ${y} q8 -7 18 -2 q6 -6 14 0 q5 -3 9 2 Z`} />
    <path d={`M96 ${y + 6} q9 -8 20 -2 q7 -6 15 1 q6 -2 9 3 Z`} />
  </g>
);

export const Rain = ({ c = '#e9eef2', o = 0.6 }: { c?: string; o?: number }) => (
  <g stroke={c} strokeWidth={0.7} opacity={o}>
    {Array.from({ length: 34 }, (_, i) => {
      const x = (i * 37) % W;
      const y = (i * 23) % 70;
      return <line key={i} x1={x} y1={y} x2={x - 4} y2={y + 12} />;
    })}
  </g>
);

export const SnowFall = () => (
  <g fill="#fff" opacity={0.9}>
    {Array.from({ length: 40 }, (_, i) => <circle key={i} cx={(i * 41) % W} cy={(i * 29) % 80} r={i % 3 === 0 ? 1.3 : 0.8} />)}
  </g>
);

export const Lightning = ({ x, y }: { x: number; y: number }) => <path d={`M${x} ${y} l-6 14 h5 l-7 16 l14 -20 h-6 l6 -10 Z`} fill="#f6e27a" />;

// ---- Land, sea and buildings --------------------------------------------------

export const Mountains = ({ y = 58, c = '#7b8a8f', o = 0.55, alt = false }: { y?: number; c?: string; o?: number; alt?: boolean }) => (
  <path
    d={alt
      ? `M0 ${y} L18 ${y - 18} L30 ${y - 9} L50 ${y - 30} L70 ${y - 8} L92 ${y - 24} L112 ${y - 6} L134 ${y - 26} L160 ${y - 4} V90 H0 Z`
      : `M0 ${y} L22 ${y - 22} L38 ${y - 10} L60 ${y - 34} L80 ${y - 12} L100 ${y - 20} L122 ${y - 6} L142 ${y - 28} L160 ${y - 14} V90 H0 Z`}
    fill={c}
    opacity={o}
  />
);

export const Fuji = ({ x = 110, y = 62, s = 1 }: { x?: number; y?: number; s?: number }) => (
  <g transform={`translate(${x} ${y}) scale(${s})`}>
    <path d="M-40 0 L-9 -34 L9 -34 L40 0 Z" fill="#6f8796" />
    <path d="M-9 -34 L9 -34 L15 -27 L9 -29 L4 -24 L0 -29 L-5 -24 L-9 -29 L-15 -27 Z" fill="#fff" />
  </g>
);

export const Ground = ({ y = 72, c = '#8c7a55' }: { y?: number; c?: string }) => <rect x={0} y={y} width={W} height={H - y} fill={c} />;

export const Hill = ({ y = 70, c = '#6d7a4a' }: { y?: number; c?: string }) => <path d={`M0 ${y} Q40 ${y - 12} 80 ${y - 4} T160 ${y - 6} V90 H0 Z`} fill={c} />;

export const Sea = ({ y = 62, c = '#2f5d7c' }: { y?: number; c?: string }) => (
  <g>
    <rect x={0} y={y} width={W} height={H - y} fill={c} />
    <g fill="none" stroke="#e9f1f2" strokeWidth={0.9} opacity={0.75}>
      {[0, 1, 2].map((row) => (
        <path key={row} d={Array.from({ length: 9 }, (_, i) => `M${i * 20 + (row % 2) * 10} ${y + 6 + row * 8} q5 -4 10 0`).join(' ')} />
      ))}
    </g>
  </g>
);

/** A curling great wave (left side). */
export const Wave = ({ x = 0, y = 90, s = 1 }: { x?: number; y?: number; s?: number }) => (
  <g transform={`translate(${x} ${y}) scale(${s})`}>
    <path d="M0 0 V-34 Q10 -52 32 -46 Q46 -42 44 -30 Q36 -40 28 -34 Q20 -28 30 -18 Q40 -10 60 -8 L70 0 Z" fill="#244c6a" />
    <path d="M28 -34 Q36 -40 44 -30 l-3 -1 l-1 3 l-3 -3 l-2 3 l-2 -3 Z" fill="#fff" />
  </g>
);

export const Paddies = ({ y = 70, c = '#7fa04c' }: { y?: number; c?: string }) => (
  <g>
    <rect x={0} y={y} width={W} height={H - y} fill={c} />
    <g stroke="#c8d99a" strokeWidth={0.8} opacity={0.8}>
      {Array.from({ length: 4 }, (_, i) => <line key={i} x1={0} y1={y + 4 + i * 5} x2={W} y2={y + 2 + i * 5} />)}
      {Array.from({ length: 6 }, (_, i) => <line key={`v${i}`} x1={i * 30 + 10} y1={y} x2={i * 30 - 4} y2={H} />)}
    </g>
  </g>
);

export const Field = ({ y = 70 }: { y?: number }) => (
  <g>
    <rect x={0} y={y} width={W} height={H - y} fill="#c9a94f" />
    <g stroke="#a7832e" strokeWidth={0.8}>
      {Array.from({ length: 30 }, (_, i) => <line key={i} x1={i * 5.5} y1={y + 2 + (i % 3) * 4} x2={i * 5.5 + 2} y2={y - 4 + (i % 3) * 4} />)}
    </g>
  </g>
);

/** A tenshu keep: stone base and stacked roofs. */
export function Castle({ x, y, s = 1, c = INK, tiers = 3 }: Fig & { tiers?: number }) {
  const roofs = Array.from({ length: tiers }, (_, i) => {
    const w = 16 - i * 4;
    const yy = -10 - i * 7;
    return (
      <g key={i}>
        <rect x={-w / 2 + 1.5} y={yy - 1} width={w - 3} height={5} fill="#efe6d2" />
        <path d={`M${-w / 2 - 3} ${yy - 1} Q${-w / 2} ${yy - 3} ${-w / 2 + 1} ${yy - 4} L${w / 2 - 1} ${yy - 4} Q${w / 2} ${yy - 3} ${w / 2 + 3} ${yy - 1} Z`} />
      </g>
    );
  });
  return at(
    { x, y, s },
    <>
      <path d="M-13 0 L-10 -9 L10 -9 L13 0 Z" fill="#6b6359" />
      <g stroke="#4a443d" strokeWidth={0.3}>
        <line x1={-11.5} y1={-4.5} x2={11.5} y2={-4.5} />
      </g>
      {roofs}
      <path d={`M-2 ${-10 - tiers * 7 + 2} l2 -4 l2 4 Z`} fill={GOLD} />
    </>,
    c,
  );
}

/** A low stone wall with a gate. */
export const StoneWall = ({ x = 0, y = 78, w = 160 }: { x?: number; y?: number; w?: number }) => (
  <g>
    <path d={`M${x} ${y} L${x + 4} ${y - 12} L${x + w - 4} ${y - 12} L${x + w} ${y} Z`} fill="#7d756a" />
    <g stroke="#5e574e" strokeWidth={0.5}>
      {Array.from({ length: Math.floor(w / 8) }, (_, i) => <line key={i} x1={x + 4 + i * 8} y1={y - 12} x2={x + 2 + i * 8} y2={y} />)}
      <line x1={x + 2} y1={y - 6} x2={x + w - 2} y2={y - 6} />
    </g>
  </g>
);

export const Torii = ({ x, y, s = 1 }: Fig) =>
  at(
    { x, y, s },
    <>
      <rect x={-8} y={-20} width={2} height={20} />
      <rect x={6} y={-20} width={2} height={20} />
      <path d="M-13 -22 Q0 -26 13 -22 L13 -20 L-13 -20 Z" />
      <rect x={-10} y={-17} width={20} height={1.6} />
    </>,
    RED,
  );

export const Pagoda = ({ x, y, s = 1 }: Fig) =>
  at(
    { x, y, s },
    <>
      {[0, 1, 2, 3].map((i) => (
        <g key={i}>
          <rect x={-3.5 + i * 0.5} y={-7 - i * 6} width={7 - i} height={5} fill="#7a3b2a" />
          <path d={`M${-9 + i} ${-7 - i * 6} L${9 - i} ${-7 - i * 6} L${6 - i} ${-10 - i * 6} L${-6 + i} ${-10 - i * 6} Z`} />
        </g>
      ))}
      <rect x={-0.4} y={-36} width={0.8} height={8} />
    </>,
  );

export const Pine = ({ x, y, s = 1 }: Fig) =>
  at(
    { x, y, s },
    <>
      <path d="M0 0 Q1 -10 -2 -18 L0 -18 Q3 -10 2 0 Z" fill="#4a3628" />
      <ellipse cx={-6} cy={-18} rx={9} ry={3} fill="#2f4a32" />
      <ellipse cx={4} cy={-22} rx={8} ry={2.6} fill="#2f4a32" />
      <ellipse cx={-2} cy={-26} rx={6} ry={2.4} fill="#2f4a32" />
    </>,
  );

export const House = ({ x, y, s = 1 }: Fig) =>
  at(
    { x, y, s },
    <>
      <rect x={-8} y={-7} width={16} height={7} fill="#cdb98f" />
      <path d="M-11 -7 L0 -14 L11 -7 Z" fill="#5a4a3a" />
      <rect x={-2} y={-5} width={4} height={5} fill="#5a4a3a" />
    </>,
  );

export const Tent = ({ x, y, s = 1, c = '#efe6d2' }: Fig) =>
  at(
    { x, y, s },
    <>
      <path d="M-12 0 L0 -12 L12 0 Z" fill={c} stroke={INK} strokeWidth={0.6} />
      <path d="M-2 0 L0 -6 L2 0 Z" fill={INK} />
    </>,
  );

/** A war curtain (jinmaku) with a clan crest. */
export const Curtain = ({ x = 0, y = 70, w = 160, c = '#efe6d2' }: { x?: number; y?: number; w?: number; c?: string }) => (
  <g>
    <rect x={x} y={y - 16} width={w} height={16} fill={c} />
    {Array.from({ length: Math.floor(w / 40) }, (_, i) => (
      <circle key={i} cx={x + 20 + i * 40} cy={y - 8} r={5} fill="none" stroke={INK} strokeWidth={1.4} />
    ))}
    <line x1={x} y1={y - 16} x2={x + w} y2={y - 16} stroke={INK} strokeWidth={1.2} />
  </g>
);

// ---- Things ------------------------------------------------------------------------

export const Coins = ({ x, y, n = 3, s = 1 }: Fig & { n?: number }) =>
  at(
    { x, y, s },
    <>
      {Array.from({ length: n }, (_, i) => (
        <g key={i} transform={`translate(${(i % 3) * 7 - 7} ${-Math.floor(i / 3) * 3.5 - i * 0.2})`}>
          <ellipse cx={0} cy={0} rx={5} ry={2.4} fill={GOLD} stroke="#8a6a1c" strokeWidth={0.5} />
          <rect x={-1.2} y={-0.9} width={2.4} height={1.8} fill="#8a6a1c" />
        </g>
      ))}
    </>,
  );

/** An oval gold coin (koban). */
export const Koban = ({ x, y, s = 1 }: Fig) =>
  at(
    { x, y, s },
    <>
      <ellipse cx={0} cy={-8} rx={5} ry={8} fill={GOLD} stroke="#8a6a1c" strokeWidth={0.6} />
      <g stroke="#8a6a1c" strokeWidth={0.4}>
        {[-12, -10, -8, -6, -4].map((yy) => <line key={yy} x1={-3} y1={yy} x2={3} y2={yy} />)}
      </g>
    </>,
  );

export const RiceBales = ({ x, y, n = 3, s = 1 }: Fig & { n?: number }) =>
  at(
    { x, y, s },
    <>
      {Array.from({ length: n }, (_, i) => {
        const row = i < 3 ? 0 : 1;
        const cx = row === 0 ? (i - 1) * 9 : (i - 3.5) * 9;
        const cy = row === 0 ? -3.5 : -10;
        return (
          <g key={i}>
            <ellipse cx={cx} cy={cy} rx={5} ry={3.6} fill="#d8bf78" stroke="#8a7036" strokeWidth={0.5} />
            <line x1={cx - 2.5} y1={cy - 3} x2={cx - 2.5} y2={cy + 3} stroke="#8a7036" strokeWidth={0.7} />
            <line x1={cx + 2.5} y1={cy - 3} x2={cx + 2.5} y2={cy + 3} stroke="#8a7036" strokeWidth={0.7} />
          </g>
        );
      })}
    </>,
  );

export const Scroll = ({ x, y, s = 1, c = PAPER }: Fig) =>
  at(
    { x, y, s },
    <>
      <rect x={-10} y={-14} width={20} height={14} fill={c} stroke={INK} strokeWidth={0.6} />
      <rect x={-12} y={-15.5} width={24} height={2} rx={1} fill="#7a4a2a" />
      <rect x={-12} y={-1} width={24} height={2} rx={1} fill="#7a4a2a" />
      <g stroke={INK} strokeWidth={0.6}>
        {[-6, -2, 2, 6].map((xx) => <line key={xx} x1={xx} y1={-11} x2={xx} y2={-3} />)}
      </g>
      <rect x={4} y={-6} width={3} height={3} fill={RED} />
    </>,
  );

/** A clan banner (nobori) on a pole. */
export const Banner = ({ x, y, s = 1, c = RED }: Fig) =>
  at(
    { x, y, s },
    <>
      <rect x={-0.5} y={-30} width={1} height={30} />
      <rect x={0.5} y={-29} width={6} height={16} fill={c} />
      <circle cx={3.5} cy={-23} r={1.8} fill="#fff" />
      <rect x={0.5} y={-30} width={7} height={1} />
    </>,
  );

export const Fire = ({ x, y, s = 1 }: Fig) =>
  at(
    { x, y, s },
    <>
      <path d="M-6 0 Q-7 -8 -2 -12 Q-3 -7 0 -6 Q0 -12 3 -16 Q4 -9 7 -6 Q8 -2 6 0 Z" fill="#e06a2a" />
      <path d="M-3 0 Q-3 -5 0 -7 Q1 -4 3 -3 Q4 -1 3 0 Z" fill="#f6c94a" />
      <path d="M-8 1 L8 -1 M-8 -1 L8 1" stroke="#4a3628" strokeWidth={1.4} />
    </>,
  );

export const Smoke = ({ x, y, s = 1 }: Fig) =>
  at(
    { x, y, s },
    <g fill="#e8e4dc" opacity={0.85}>
      <circle cx={0} cy={0} r={4} />
      <circle cx={5} cy={-3} r={5} />
      <circle cx={11} cy={-1} r={4} />
      <circle cx={7} cy={2} r={3.5} />
    </g>,
  );

export const Crane = ({ x, y, s = 1 }: Fig) =>
  at(
    { x, y, s },
    <>
      <path d="M-10 0 Q-4 -6 0 -2 Q6 -8 12 -4 Q6 -4 2 1 Q-2 -2 -10 0 Z" fill="#fff" stroke={INK} strokeWidth={0.4} />
      <path d="M0 -1 L9 1" stroke={INK} strokeWidth={0.8} />
      <circle cx={9.6} cy={1} r={0.8} fill={RED} />
    </>,
  );

export const Hammer = ({ x, y, s = 1 }: Fig) =>
  at(
    { x, y, s },
    <>
      <rect x={-0.8} y={-16} width={1.6} height={16} fill="#7a5a3a" transform="rotate(-30)" />
      <rect x={-4} y={-19} width={8} height={4} transform="rotate(-30)" />
    </>,
  );

export const Anvil = ({ x, y, s = 1 }: Fig) =>
  at({ x, y, s }, <path d="M-8 -8 H8 Q8 -5 4 -5 L3 -2 H5 V0 H-5 V-2 H-3 L-4 -5 Q-10 -6 -8 -8 Z" />);

export const Sake = ({ x, y, s = 1 }: Fig) =>
  at(
    { x, y, s },
    <>
      <path d="M-3 0 Q-5 -6 -2 -9 V-12 H2 V-9 Q5 -6 3 0 Z" fill="#efe6d2" stroke={INK} strokeWidth={0.5} />
      <path d="M6 0 L5 -3 H10 L9 0 Z" fill={RED} />
    </>,
  );

export const Skull = ({ x, y, s = 1 }: Fig) =>
  at(
    { x, y, s },
    <>
      <circle cx={0} cy={-6} r={5} fill="#efe6d2" />
      <rect x={-3} y={-2} width={6} height={3} fill="#efe6d2" />
      <circle cx={-1.8} cy={-6} r={1.2} fill={INK} />
      <circle cx={1.8} cy={-6} r={1.2} fill={INK} />
    </>,
  );

export const Arrows = ({ x, y, s = 1, n = 5 }: Fig & { n?: number }) =>
  at(
    { x, y, s },
    <g stroke={INK} strokeWidth={0.6}>
      {Array.from({ length: n }, (_, i) => (
        <g key={i} transform={`translate(${i * 6} ${i * 2})`}>
          <line x1={0} y1={0} x2={18} y2={-6} />
          <path d={`M18 -6 l-3 -0.2 l0.9 2 Z`} fill={INK} />
        </g>
      ))}
    </g>,
  );

/** A folded fan. */
export const Fan = ({ x, y, s = 1, c = GOLD }: Fig) =>
  at(
    { x, y, s },
    <>
      <path d="M0 0 L-12 -12 A17 17 0 0 1 12 -12 Z" fill={c} stroke={INK} strokeWidth={0.6} />
      <circle cx={0} cy={-9} r={3} fill={RED} />
      <g stroke={INK} strokeWidth={0.3}>
        {[-8, -4, 0, 4, 8].map((xx) => <line key={xx} x1={0} y1={0} x2={xx} y2={-14} />)}
      </g>
    </>,
  );

/** A pair of hands meeting (an agreement). */
export const Clasp = ({ x, y, s = 1 }: Fig) =>
  at(
    { x, y, s },
    <>
      <path d="M-16 -4 L-6 -8 Q-2 -10 2 -7 L6 -4 L2 -2 L-6 -2 L-16 0 Z" fill="#e2c49c" stroke={INK} strokeWidth={0.5} />
      <path d="M16 -4 L6 -8 Q2 -10 -2 -7 L-3 -5 L2 -4 L6 -1 L16 0 Z" fill="#d1ae82" stroke={INK} strokeWidth={0.5} />
      <rect x={-22} y={-6} width={7} height={7} fill={RED} />
      <rect x={15} y={-6} width={7} height={7} fill="#2f5d7c" />
    </>,
  );

// ---- People ------------------------------------------------------------------

/** Ashigaru with jingasa and yari. */
export const Spearman = (f: Fig) =>
  at(
    f,
    <>
      <path d="M-4.5 -19 L0 -23.5 L4.5 -19 Z" />
      <circle cx={0} cy={-17.4} r={1.7} />
      <path d="M-2.6 -15.8 L2.6 -15.8 L3.2 -8 L-3.2 -8 Z" />
      <path d="M-3.2 -8 L-3.8 0 L-1.6 0 L0 -5 L1.6 0 L3.8 0 L3.2 -8 Z" />
      <path d="M-2 -4 L10 -34" stroke={INK} strokeWidth={0.9} />
      <path d="M10 -34 l0.6 -3 l0.8 3.2 Z" />
    </>,
    f.c,
  );

/** Samurai in armour with a horned helmet, sword raised. */
export const Samurai = (f: Fig) =>
  at(
    f,
    <>
      <path d="M-4 -23 Q0 -21 4 -23 L2.6 -20 L-2.6 -20 Z" fill={GOLD} />
      <path d="M-3 -20 Q0 -23 3 -20 L3.6 -18 L-3.6 -18 Z" />
      <circle cx={0} cy={-17} r={1.8} />
      <path d="M-4.5 -15.5 L4.5 -15.5 L5.5 -8 L-5.5 -8 Z" />
      <path d="M-5.5 -8 L-4.5 0 L-1.6 0 L0 -4 L1.6 0 L4.5 0 L5.5 -8 Z" />
      <path d="M4 -14 L8 -17" stroke={INK} strokeWidth={1.4} />
      <path d="M8 -17 Q14 -24 18 -30" stroke="#d8d8d0" strokeWidth={1.1} fill="none" />
      <rect x={-7} y={-22} width={1} height={10} />
      <rect x={-10} y={-29} width={4} height={9} fill={f.c && f.c !== INK ? f.c : RED} />
    </>,
  );

/** A mounted warrior. */
export const Horseman = (f: Fig) =>
  at(
    f,
    <>
      <path d="M-11 -9 Q-12 -14 -6 -15 L6 -15 Q9 -16 11 -20 L13 -24 L16 -22 L14 -18 Q12 -12 9 -9 Z" />
      <path d="M-10 -9 L-12 0 L-10 0 L-8 -8 Z M-6 -9 L-5 0 L-3 0 L-3 -9 Z M4 -9 L6 0 L8 0 L7 -9 Z M8 -10 L12 -2 L13.5 -3 L10 -11 Z" />
      <path d="M-11 -13 Q-16 -12 -17 -6" stroke={INK} strokeWidth={1.2} fill="none" />
      <path d="M-2 -15 L-3 -22 L2 -22 L3 -15 Z" />
      <circle cx={0} cy={-24} r={1.8} />
      <path d="M-2 -26 Q0 -28 2 -26 Z" fill={GOLD} />
      <path d="M2 -21 L14 -34" stroke={INK} strokeWidth={0.9} />
      <rect x={-5} y={-36} width={1} height={14} />
      <rect x={-9} y={-35} width={4} height={8} fill={f.c && f.c !== INK ? f.c : RED} />
    </>,
  );

/** A kneeling arquebusier firing. */
export const Gunner = (f: Fig) =>
  at(
    f,
    <>
      <path d="M-4.5 -15 L0 -19 L4.5 -15 Z" />
      <circle cx={0} cy={-13.6} r={1.6} />
      <path d="M-3 -12 L3 -12 L3.5 -5 L-3.5 -5 Z" />
      <path d="M-3.5 -5 L-6 0 L3 0 L5 -2 L2 -5 Z" />
      <path d="M-2 -10 L16 -13" stroke={INK} strokeWidth={1.3} />
      <circle cx={19} cy={-13.5} r={2.6} fill="#e8e4dc" opacity={0.9} />
      <circle cx={23} cy={-15} r={3.2} fill="#e8e4dc" opacity={0.8} />
      <circle cx={17.4} cy={-13.4} r={1} fill="#f6c94a" />
    </>,
    f.c,
  );

/** A standing lord with a fan (daimyo / courtier). */
export const Lord = (f: Fig) =>
  at(
    f,
    <>
      <path d="M-1.4 -24 L1.4 -24 L1 -20 L-1 -20 Z" />
      <circle cx={0} cy={-18.5} r={2} />
      <path d="M-7 -16 L7 -16 L9 0 L-9 0 Z" fill={f.c ?? INK} />
      <path d="M-7 -16 L-2 -16 L0 -10 L2 -16 L7 -16 L5 -14 L0 -8 L-5 -14 Z" fill="#efe6d2" opacity={0.25} />
      <path d="M6 -12 L12 -18 L14 -14 Z" fill={GOLD} />
    </>,
  );

/** A peasant in a straw hat, with a hoe or bamboo spear. */
export const Peasant = (f: Fig & { spear?: boolean }) =>
  at(
    f,
    <>
      <path d="M-6 -18 Q0 -23 6 -18 Z" fill="#c8a85a" />
      <circle cx={0} cy={-16} r={1.6} />
      <path d="M-2.4 -14.5 L2.4 -14.5 L3 -7 L-3 -7 Z" />
      <path d="M-3 -7 L-3 0 L-1.3 0 L0 -4 L1.3 0 L3 0 L3 -7 Z" />
      {f.spear ? <path d="M-1 -4 L8 -30" stroke="#7a8a3a" strokeWidth={1} /> : <path d="M2 -12 L9 -2 M7 -1 L11 -3" stroke="#6a4a2a" strokeWidth={0.9} />}
    </>,
    f.c,
  );

/** A merchant carrying goods on a shoulder pole. */
export const Merchant = (f: Fig) =>
  at(
    f,
    <>
      <circle cx={0} cy={-17.5} r={1.8} />
      <path d="M-3 -15.6 L3 -15.6 L4 -6 L-4 -6 Z" fill="#3a4a6a" />
      <path d="M-4 -6 L-3.6 0 L-1.4 0 L0 -4 L1.4 0 L3.6 0 L4 -6 Z" />
      <path d="M-12 -15 L12 -17" stroke="#7a5a3a" strokeWidth={1} />
      <rect x={-14} y={-14} width={5} height={6} fill="#c8a85a" />
      <rect x={9} y={-16} width={5} height={6} fill="#c8a85a" />
    </>,
  );

/** A monk with a staff (for Ikkō-ikki and pilgrims). */
export const Monk = (f: Fig) =>
  at(
    f,
    <>
      <circle cx={0} cy={-17} r={2} />
      <path d="M-4 -15 L4 -15 L5 0 L-5 0 Z" fill={f.c ?? '#6a5a7a'} />
      <path d="M-4 -15 L4 -6" stroke="#efe6d2" strokeWidth={1.2} opacity={0.6} />
      <path d="M6 0 L6 -24" stroke="#6a4a2a" strokeWidth={0.9} />
      <circle cx={6} cy={-25} r={1.4} fill="none" stroke="#6a4a2a" strokeWidth={0.6} />
    </>,
  );

// ---- Ships ---------------------------------------------------------------------------

/** A sail ship (atakebune / trade ship). */
export const Ship = ({ x, y, s = 1, flip, c = '#efe6d2', flag = RED }: Fig & { flag?: string }) =>
  at(
    { x, y, s, flip },
    <>
      <path d="M-18 -4 L18 -4 L14 2 L-14 2 Z" />
      <rect x={-12} y={-8} width={18} height={4} fill="#5a4a3a" />
      <rect x={-0.7} y={-32} width={1.4} height={26} />
      <rect x={-9} y={-30} width={18} height={20} fill={c} stroke={INK} strokeWidth={0.5} />
      <g stroke={INK} strokeWidth={0.4}>
        {[-24, -18, -12].map((yy) => <line key={yy} x1={-9} y1={yy} x2={9} y2={yy} />)}
      </g>
      <rect x={-0.7} y={-37} width={4} height={3} fill={flag} />
    </>,
  );

/** Wraps a scene in its svg. */
export function Scene({ children, title, className }: { children: ReactNode; title?: string; className?: string }) {
  return (
    <svg className={`art ${className ?? ''}`} viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="xMidYMid slice" role="img" aria-label={title}>
      {title && <title>{title}</title>}
      {children}
      <rect x={0.5} y={0.5} width={W - 1} height={H - 1} fill="none" stroke={INK} strokeOpacity={0.35} />
    </svg>
  );
}
