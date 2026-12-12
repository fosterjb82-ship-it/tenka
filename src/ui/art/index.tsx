// Artwork for every card, season event and action: small woodblock-style
// scenes composed from the motifs. Era versions of a card share one scene.

import type { ReactNode } from 'react';
import type { ActionKind } from '../turn';
import {
  Anvil, Arrows, Banner, Castle, Clasp, Clouds, Coins, Crane, Curtain, Fan, Field, Fire, Fuji, GOLD, Ground, Gunner, Hammer, Hill, Horseman,
  House, INK, Koban, Lightning, Lord, Merchant, Monk, Moon, Mountains, Paddies, Pagoda, Peasant, Pine, Rain, RED, RiceBales, Samurai, Scene,
  Scroll, Sea, Ship, Skull, Sky, Smoke, SnowFall, Spearman, StoneWall, Sun, Tent, Torii, Wave, Sake,
} from './motifs';

const BLUE = '#2f5d7c';
const GREEN = '#3f6a3a';
const PURPLE = '#5a3f78';
const ORANGE = '#c8742a';
const BLACK = '#2a2a2a';

/** The scene for each art key (cards without their era suffix, events, actions). */
const SCENES: Record<string, (k: string) => ReactNode> = {
  // ---- Tactics -------------------------------------------------------------
  spear_wall: (k) => (
    <>
      <Sky kind="dawn" id={k} /><Sun x={124} y={26} /><Mountains y={60} /><Ground y={74} />
      {[20, 34, 48, 62, 76, 90].map((x, i) => <Spearman key={x} x={x + 20} y={80 - (i % 2)} s={1.25} />)}
    </>
  ),
  fierce_assault: (k) => (
    <>
      <Sky kind="blood" id={k} /><Mountains y={62} c="#5a2a22" o={0.6} /><Ground y={74} c="#6a4a32" />
      <Castle x={132} y={70} s={1.2} /><Samurai x={52} y={82} s={1.4} /><Samurai x={78} y={84} s={1.3} /><Spearman x={30} y={82} s={1.2} /><Arrows x={60} y={40} />
    </>
  ),
  hold_the_castle: (k) => (
    <>
      <Sky kind="dusk" id={k} /><Castle x={82} y={66} s={1.9} tiers={3} /><StoneWall y={84} />
      <Spearman x={30} y={74} s={0.9} /><Spearman x={130} y={74} s={0.9} flip /><Arrows x={12} y={36} n={4} />
    </>
  ),
  ambush: (k) => (
    <>
      <Sky kind="mist" id={k} /><Mountains y={58} c="#5a6a5a" /><Pine x={20} y={86} s={2} /><Pine x={142} y={88} s={2.2} />
      <Hill y={76} c="#4e5e3a" /><Samurai x={40} y={86} s={1.1} /><Spearman x={118} y={86} s={1.1} flip />
      <g opacity={0.55}><Spearman x={70} y={66} s={0.6} /><Spearman x={80} y={66} s={0.6} /><Spearman x={90} y={66} s={0.6} /></g>
    </>
  ),
  cavalry_charge: (k) => (
    <>
      <Sky kind="day" id={k} /><Clouds /><Mountains y={60} /><Field y={72} />
      <Horseman x={44} y={84} s={1.2} /><Horseman x={84} y={82} s={1.25} c={ORANGE} /><Horseman x={124} y={84} s={1.2} />
    </>
  ),
  ordered_retreat: (k) => (
    <>
      <Sky kind="dusk" id={k} /><Mountains y={56} /><Ground y={72} c="#7a6a4a" />
      <Castle x={22} y={66} s={0.9} />
      {[60, 80, 100, 120].map((x) => <Spearman key={x} x={x} y={80} s={1} flip />)}<Banner x={140} y={80} s={1} flip />
    </>
  ),
  ruthless_pursuit: (k) => (
    <>
      <Sky kind="blood" id={k} /><Ground y={72} c="#5a3a2a" />
      <Horseman x={40} y={84} s={1.2} /><Horseman x={70} y={84} s={1.1} />
      <g opacity={0.6}><Spearman x={112} y={80} s={0.8} /><Spearman x={130} y={81} s={0.8} /><Spearman x={146} y={80} s={0.8} /></g>
    </>
  ),
  rally: (k) => (
    <>
      <Sky kind="dawn" id={k} /><Sun x={80} y={40} r={16} /><Hill y={74} c="#5e6e3e" />
      <Lord x={80} y={80} s={1.2} c={RED} /><Banner x={58} y={82} /><Banner x={104} y={82} />
      <Spearman x={30} y={86} /><Spearman x={130} y={86} flip /><Samurai x={44} y={88} /><Samurai x={118} y={88} flip />
    </>
  ),
  turncoat: (k) => (
    <>
      <Sky kind="night" id={k} /><Moon x={130} y={20} /><Ground y={74} c="#3a3a4a" />
      <Curtain y={74} c="#d8cfb8" /><Samurai x={56} y={84} s={1.2} /><Samurai x={104} y={84} s={1.2} flip c={BLUE} />
      <path d="M72 40 q8 -8 16 0" stroke={GOLD} strokeWidth={1.4} fill="none" /><path d="M88 40 l-3 -3 l0 5 Z" fill={GOLD} />
    </>
  ),
  lightning_strike: (k) => (
    <>
      <Sky kind="storm" id={k} /><Lightning x={110} y={4} /><Rain /><Ground y={74} c="#4a4a42" />
      <Castle x={124} y={70} s={1.1} /><Horseman x={50} y={84} s={1.3} /><Samurai x={84} y={86} s={1.1} />
    </>
  ),
  // ---- Agendas ---------------------------------------------------------------
  coastal_lord: (k) => (
    <>
      <Sky kind="day" id={k} /><Clouds /><Sea y={56} /><Castle x={36} y={60} s={1.2} />
      <path d="M0 60 L60 60 L52 68 L0 70 Z" fill="#8c7a55" /><Ship x={104} y={76} s={0.9} /><Ship x={136} y={72} s={0.6} />
    </>
  ),
  breadbasket: (k) => (
    <>
      <Sky kind="gold" id={k} /><Sun x={128} y={24} c="#e08a3a" /><Mountains y={56} c="#8a8a5a" /><Paddies y={62} />
      <RiceBales x={60} y={86} n={5} s={1.4} /><Peasant x={112} y={84} s={1.1} />
    </>
  ),
  merchant_prince: (k) => (
    <>
      <Sky kind="gold" id={k} /><House x={30} y={70} s={1.4} /><House x={128} y={70} s={1.4} /><Ground y={70} c="#b09a6a" />
      <Merchant x={80} y={84} s={1.3} /><Coins x={40} y={86} n={6} s={1.2} /><Koban x={124} y={88} s={1.2} />
    </>
  ),
  castle_lord: (k) => (
    <>
      <Sky kind="dawn" id={k} /><Sun x={36} y={26} /><Hill y={70} c="#6a7a4a" />
      <Castle x={44} y={72} s={0.9} /><Castle x={84} y={66} s={1.5} /><Castle x={126} y={72} s={0.9} />
    </>
  ),
  proven_in_battle: (k) => (
    <>
      <Sky kind="dusk" id={k} /><Sun x={30} y={30} r={14} /><Ground y={74} c="#6a5a3a" />
      <Samurai x={80} y={84} s={1.6} /><Banner x={112} y={84} s={1.2} /><g opacity={0.5}><Banner x={130} y={82} s={0.9} flip c={BLUE} /></g>
    </>
  ),
  humble_the_mighty: (k) => (
    <>
      <Sky kind="storm" id={k} /><Ground y={74} c="#5a5a4a" />
      <Castle x={110} y={70} s={1.6} c="#3a3a40" /><Samurai x={46} y={86} s={1.4} /><Arrows x={60} y={46} n={4} />
    </>
  ),
  envoy_to_the_capital: (k) => (
    <>
      <Sky kind="day" id={k} /><Clouds /><Mountains y={60} c="#7a8a9a" /><Ground y={74} c="#b09a6a" />
      <Pagoda x={120} y={76} s={1.2} /><Torii x={84} y={78} /><Lord x={44} y={84} c={PURPLE} /><Scroll x={60} y={80} s={0.6} />
    </>
  ),
  // ---- Upgrades ---------------------------------------------------------------
  granary: (k) => (
    <>
      <Sky kind="gold" id={k} /><Ground y={72} c="#9a8a5a" />
      <g transform="translate(80 74)"><rect x={-24} y={-22} width={48} height={22} fill="#7a5a3a" /><path d="M-30 -22 L0 -36 L30 -22 Z" fill={INK} /><rect x={-6} y={-14} width={12} height={14} fill="#3a2a1a" /></g>
      <RiceBales x={30} y={84} n={5} /><RiceBales x={130} y={84} n={3} />
    </>
  ),
  mint: (k) => (
    <>
      <Sky kind="gold" id={k} /><Ground y={72} c="#6a5a4a" /><Anvil x={60} y={78} s={1.6} /><Hammer x={74} y={64} s={1.3} />
      <Koban x={110} y={82} s={1.3} /><Koban x={126} y={84} s={1.1} /><Coins x={100} y={88} n={4} />
    </>
  ),
  training_grounds: (k) => (
    <>
      <Sky kind="day" id={k} /><Ground y={72} c="#b09a6a" /><Curtain y={62} />
      <Samurai x={56} y={84} s={1.3} /><Samurai x={104} y={84} s={1.3} flip c={GOLD} />
    </>
  ),
  shipyard: (k) => (
    <>
      <Sky kind="day" id={k} /><Sea y={68} /><path d="M0 68 L70 68 L70 90 L0 90 Z" fill="#8c7a55" />
      <g stroke="#6a4a2a" strokeWidth={1.2}><line x1={30} y1={74} x2={30} y2={40} /><line x1={30} y1={40} x2={70} y2={50} /></g>
      <Ship x={100} y={78} s={1.2} /><Hammer x={46} y={70} />
    </>
  ),
  stone_walls: (k) => (
    <>
      <Sky kind="mist" id={k} /><Castle x={80} y={58} s={1.4} /><StoneWall y={86} /><StoneWall x={20} y={72} w={120} />
    </>
  ),
  archers_practice: (k) => (
    <>
      <Sky kind="green" id={k} /><Ground y={74} c="#8a9a5a" />
      <g transform="translate(130 72)"><circle r={9} fill="#efe6d2" /><circle r={6} fill={RED} /><circle r={3} fill="#efe6d2" /><circle r={1.2} fill={INK} /></g>
      <Spearman x={34} y={84} /><Arrows x={46} y={60} n={3} />
      <g transform="translate(26 84)"><path d="M6 -30 Q16 -16 6 -2" stroke={INK} strokeWidth={1} fill="none" /></g>
    </>
  ),
  arquebus_corps: (k) => (
    <>
      <Sky kind="mist" id={k} /><Ground y={74} c="#7a6a4a" /><Smoke x={110} y={56} s={2} />
      <Gunner x={40} y={84} s={1.3} /><Gunner x={68} y={82} s={1.3} /><Gunner x={96} y={84} s={1.3} />
    </>
  ),
  // ---- Clan cards ---------------------------------------------------------------
  okehazama: (k) => (
    <>
      <Sky kind="storm" id={k} /><Rain o={0.8} /><Hill y={70} c="#3e4e32" /><Curtain x={70} y={74} w={90} c="#c8bfa8" />
      <Samurai x={30} y={86} s={1.3} c={RED} /><Samurai x={52} y={88} s={1.2} c={RED} />
    </>
  ),
  nagashino_volley: (k) => (
    <>
      <Sky kind="day" id={k} /><Ground y={74} c="#8a7a4a" />
      <g stroke="#6a4a2a" strokeWidth={1.2}>{[60, 70, 80, 90].map((x) => <line key={x} x1={x} y1={86} x2={x - 3} y2={62} />)}<line x1={54} y1={70} x2={92} y2={70} /></g>
      <Gunner x={30} y={86} s={1.2} c={INK} /><Gunner x={44} y={84} s={1.2} /><Smoke x={96} y={62} s={1.6} /><Horseman x={140} y={84} s={1} flip c={ORANGE} />
    </>
  ),
  tenka_fubu: (k) => (
    <>
      <Sky kind="gold" id={k} /><Sun x={80} y={32} r={18} /><Hill y={72} c="#5a6a3a" />
      <Castle x={80} y={74} s={1.4} /><Banner x={40} y={84} s={1.3} /><Banner x={120} y={84} s={1.3} flip />
      <text x={80} y={36} textAnchor="middle" fontSize={11} fill="#fff" fontFamily="serif">天下</text>
    </>
  ),
  years_as_a_hostage: (k) => (
    <>
      <Sky kind="snow" id={k} /><House x={80} y={74} s={2.4} /><Ground y={74} c="#c8c0aa" /><Pine x={30} y={84} s={1.4} />
      <Lord x={104} y={86} s={0.8} c={GREEN} /><Crane x={128} y={30} />
    </>
  ),
  mikawa_retainers: (k) => (
    <>
      <Sky kind="dawn" id={k} /><Ground y={74} c="#8a7a4a" /><Lord x={80} y={80} s={1.2} c={GREEN} />
      {[30, 46, 114, 130].map((x, i) => <Samurai key={x} x={x} y={86} flip={i > 1} c={GREEN} />)}
    </>
  ),
  sekigahara: (k) => (
    <>
      <Sky kind="mist" id={k} /><Mountains y={56} c="#6a7a6a" /><Ground y={74} c="#7a6a4a" />
      <Banner x={30} y={80} c={GREEN} /><Banner x={46} y={82} c={GREEN} /><Banner x={114} y={82} flip c={BLUE} /><Banner x={130} y={80} flip c={BLUE} />
      <Samurai x={80} y={86} s={1.3} c={GREEN} />
    </>
  ),
  furinkazan: (k) => (
    <>
      <Sky kind="dusk" id={k} /><Fuji x={110} y={66} /><Mountains y={64} c="#5a4a3a" o={0.5} alt />
      <Horseman x={50} y={86} s={1.4} c={ORANGE} /><Banner x={20} y={86} s={1.2} c={ORANGE} />
    </>
  ),
  kai_gold_mines: (k) => (
    <>
      <Sky kind="dusk" id={k} /><Mountains y={70} c="#5a4a3a" o={0.9} alt />
      <path d="M60 90 Q60 62 80 60 Q100 62 100 90 Z" fill="#1a1410" /><Koban x={70} y={88} /><Koban x={86} y={86} s={0.8} /><Peasant x={120} y={88} />
    </>
  ),
  mountain_fortress: (k) => (
    <>
      <Sky kind="mist" id={k} /><Mountains y={80} c="#5a5a4a" o={0.9} alt /><Castle x={92} y={46} s={1.1} /><Pine x={40} y={70} s={1.3} />
    </>
  ),
  salt_to_the_enemy: (k) => (
    <>
      <Sky kind="snow" id={k} /><SnowFall /><Ground y={74} c="#d8d4ca" />
      <Merchant x={60} y={84} s={1.2} /><Lord x={104} y={84} c={ORANGE} flip /><Banner x={30} y={84} c={PURPLE} />
    </>
  ),
  kawanakajima: (k) => (
    <>
      <Sky kind="mist" id={k} /><Sea y={74} c="#5a7a8a" />
      <Horseman x={60} y={84} s={1.3} c={PURPLE} /><Samurai x={102} y={84} s={1.3} flip c={ORANGE} />
    </>
  ),
  echigo_levy: (k) => (
    <>
      <Sky kind="snow" id={k} /><SnowFall /><Castle x={124} y={66} s={1.1} /><Ground y={74} c="#d8d4ca" />
      <Peasant x={30} y={86} spear /><Peasant x={50} y={86} spear /><Peasant x={70} y={86} spear /><Banner x={90} y={86} c={PURPLE} />
    </>
  ),
  itsukushima: (k) => (
    <>
      <Sky kind="dusk" id={k} /><Sea y={60} /><Torii x={50} y={78} s={1.6} /><Ship x={112} y={80} s={1} flag={BLUE} />
    </>
  ),
  three_arrows: (k) => (
    <>
      <Sky kind="day" id={k} />
      <g transform="translate(80 48) rotate(-20)" stroke={INK} strokeWidth={1.4}>
        {[-6, 0, 6].map((d) => <g key={d}><line x1={-40} y1={d} x2={40} y2={d} /><path d={`M40 ${d} l-6 -3 l0 6 Z`} fill={INK} /></g>)}
        <rect x={-6} y={-9} width={6} height={18} fill={RED} stroke="none" />
      </g>
      <Ground y={78} c="#8a7a4a" />
    </>
  ),
  murakami_pirates: (k) => (
    <>
      <Sky kind="storm" id={k} /><Sea y={62} c="#264a66" /><Ship x={50} y={78} s={1} c="#d8cfb8" flag={BLACK} /><Ship x={110} y={74} s={0.8} flip flag={BLUE} />
    </>
  ),
  tsurinobuse: (k) => (
    <>
      <Sky kind="mist" id={k} /><Pine x={20} y={88} s={2} /><Pine x={140} y={88} s={2} flip /><Ground y={76} c="#5e6e3e" />
      <Spearman x={80} y={84} s={1.1} flip /><g opacity={0.6}><Samurai x={40} y={88} s={0.9} /><Samurai x={120} y={88} s={0.9} flip /></g>
    </>
  ),
  tanegashima_muskets: (k) => (
    <>
      <Sky kind="day" id={k} /><Sea y={66} /><Ship x={124} y={80} s={0.9} c="#efe6d2" flag={BLACK} />
      <path d="M0 66 L70 66 L64 76 L0 78 Z" fill="#8c7a55" /><Gunner x={40} y={74} s={1.2} c={BLACK} />
    </>
  ),
  unify_kyushu: (k) => (
    <>
      <Sky kind="dawn" id={k} /><Sea y={62} /><path d="M20 90 Q30 60 60 58 Q90 54 100 70 Q120 74 118 90 Z" fill="#7a8a5a" />
      <Castle x={70} y={66} s={1} /><Banner x={96} y={74} c={BLACK} />
    </>
  ),
  // ---- Season events ---------------------------------------------------------------
  calm_spring: (k) => (
    <>
      <Sky kind="dawn" id={k} /><Fuji x={100} y={70} /><Hill y={74} c="#7a9a5a" />
      <g fill="#f3b6c2">{Array.from({ length: 14 }, (_, i) => <circle key={i} cx={10 + i * 4} cy={20 + (i % 4) * 4} r={2.2} />)}</g>
      <path d="M0 22 Q30 18 60 30" stroke="#5a3a2a" strokeWidth={1.6} fill="none" />
    </>
  ),
  planting_rains: (k) => <><Sky kind="mist" id={k} /><Rain c="#9ab0c0" /><Paddies y={64} /><Peasant x={50} y={82} /><Peasant x={96} y={84} /></>,
  late_frost: (k) => <><Sky kind="snow" id={k} /><Paddies y={64} c="#b8c8b0" /><SnowFall /><Pine x={130} y={80} s={1.3} /></>,
  peasant_levy: (k) => (
    <><Sky kind="day" id={k} /><Paddies y={68} /><Peasant x={40} y={84} spear /><Peasant x={60} y={86} spear /><Peasant x={80} y={84} spear /><Banner x={110} y={86} /></>
  ),
  pilgrims_to_ise: (k) => <><Sky kind="dawn" id={k} /><Sun x={124} y={30} /><Ground y={74} c="#b09a6a" /><Torii x={110} y={80} s={1.6} /><Monk x={40} y={84} c="#efe6d2" /><Monk x={62} y={84} c="#efe6d2" /></>,
  spring_floods: (k) => <><Sky kind="storm" id={k} /><Rain /><Sea y={58} c="#6a7a6a" /><House x={60} y={70} s={1.3} /><Pine x={120} y={70} s={1.2} /></>,
  calm_summer: (k) => <><Sky kind="day" id={k} /><Sun x={120} y={24} /><Clouds /><Paddies y={64} /><Crane x={50} y={32} /></>,
  typhoon: (k) => <><Sky kind="storm" id={k} /><Rain o={0.9} /><Sea y={62} c="#264a66" /><Wave x={0} y={90} s={1.3} /><Ship x={120} y={76} s={0.8} /></>,
  drought: (k) => (
    <><Sky kind="gold" id={k} /><Sun x={80} y={26} r={16} c="#e06a2a" /><Ground y={66} c="#b8925a" />
      <g stroke="#7a5a3a" strokeWidth={0.8}><path d="M10 74 l14 4 l10 -3 M60 80 l12 -4 l14 5 M110 74 l12 6 l20 -2" fill="none" /></g></>
  ),
  ikko_ikki: (k) => (
    <><Sky kind="blood" id={k} /><Ground y={74} c="#5a3a2a" /><Monk x={40} y={84} s={1.2} /><Peasant x={64} y={84} spear /><Peasant x={84} y={86} spear /><Peasant x={104} y={84} spear /><Fire x={136} y={80} s={1.4} /></>
  ),
  plague_in_camp: (k) => <><Sky kind="mist" id={k} /><Ground y={72} c="#7a7a5a" /><Tent x={50} y={76} s={1.4} /><Tent x={110} y={76} s={1.2} /><Skull x={80} y={84} s={1.2} /></>,
  summer_festival: (k) => (
    <><Sky kind="night" id={k} /><Moon x={128} y={20} />
      <g>{[20, 50, 80, 110, 140].map((x) => <g key={x}><line x1={x} y1={30} x2={x} y2={40} stroke="#5a3a2a" /><ellipse cx={x} cy={46} rx={6} ry={8} fill="#e8843a" /></g>)}</g>
      <path d="M0 30 Q80 40 160 30" stroke="#5a3a2a" fill="none" /><Ground y={78} c="#3a3040" /></>
  ),
  sea_lanes_open: (k) => <><Sky kind="day" id={k} /><Clouds /><Sea y={52} /><Ship x={40} y={70} s={0.8} /><Ship x={90} y={78} s={1} /><Ship x={136} y={66} s={0.6} /></>,
  calm_autumn: (k) => (
    <><Sky kind="dusk" id={k} /><Fuji x={60} y={68} /><Hill y={74} c="#8a6a3a" />
      <g fill="#c8442a">{Array.from({ length: 16 }, (_, i) => <circle key={i} cx={100 + (i % 6) * 9} cy={18 + Math.floor(i / 6) * 7} r={3} />)}</g></>
  ),
  bountiful_harvest: (k) => <><Sky kind="gold" id={k} /><Sun x={130} y={22} c="#e08a3a" /><Field y={62} /><RiceBales x={60} y={86} n={5} s={1.5} /><Peasant x={110} y={84} /></>,
  poor_harvest: (k) => <><Sky kind="storm" id={k} /><Field y={64} /><Peasant x={70} y={84} s={1.1} /><RiceBales x={110} y={86} n={1} /></>,
  nanban_ships: (k) => <><Sky kind="day" id={k} /><Sea y={60} /><Ship x={80} y={80} s={1.5} c="#efe6d2" flag={BLACK} /><Ship x={132} y={70} s={0.7} c="#efe6d2" flag={BLACK} /></>,
  tax_revolt: (k) => <><Sky kind="blood" id={k} /><Ground y={74} c="#6a4a32" /><Castle x={124} y={70} /><Peasant x={40} y={84} spear /><Peasant x={60} y={86} spear /><Fire x={86} y={84} /><Coins x={96} y={88} n={2} /></>,
  merchant_guilds: (k) => <><Sky kind="gold" id={k} /><House x={30} y={74} s={1.6} /><House x={130} y={74} s={1.6} /><Ground y={74} c="#b09a6a" /><Merchant x={70} y={86} /><Merchant x={94} y={86} flip /><Scroll x={82} y={62} s={0.6} /></>,
  ronin_for_hire: (k) => <><Sky kind="dusk" id={k} /><Ground y={74} c="#7a6a4a" /><House x={124} y={76} s={1.6} /><Samurai x={50} y={86} s={1.2} c="#6a6a6a" /><Coins x={86} y={86} n={3} /></>,
  calm_winter: (k) => <><Sky kind="snow" id={k} /><SnowFall /><Mountains y={60} c="#a8b4bc" /><Ground y={74} c="#eceae4" /><Pagoda x={110} y={80} /><Pine x={40} y={82} s={1.2} /></>,
  harsh_winter: (k) => <><Sky kind="storm" id={k} /><SnowFall /><Ground y={72} c="#d8d8d0" /><Tent x={60} y={78} s={1.3} /><Spearman x={100} y={82} /><Spearman x={116} y={82} /></>,
  heavy_snow: (k) => <><Sky kind="snow" id={k} /><SnowFall /><Mountains y={74} c="#f2f2ee" o={1} alt /><Pine x={40} y={80} s={1.3} /><Pine x={120} y={80} s={1.1} /></>,
  mild_winter: (k) => <><Sky kind="mist" id={k} /><Sun x={120} y={30} c="#e8a07a" /><Ground y={72} c="#b8b8a4" /><House x={60} y={74} s={1.4} /><Crane x={100} y={44} /></>,
  imperial_edict: (k) => <><Sky kind="gold" id={k} /><Pagoda x={120} y={78} s={1.3} /><Ground y={78} c="#b09a6a" /><Scroll x={60} y={66} s={1.6} /><Lord x={30} y={86} c={PURPLE} /></>,
  famine: (k) => <><Sky kind="storm" id={k} /><Ground y={72} c="#9a8a6a" /><RiceBales x={70} y={86} n={1} /><Skull x={100} y={84} /><Peasant x={40} y={84} /></>,
  court_intrigue: (k) => <><Sky kind="night" id={k} /><Moon x={30} y={20} /><Curtain y={70} c="#5a3f78" /><Lord x={70} y={84} c={PURPLE} /><Lord x={96} y={84} c="#3a4a6a" flip /><Fan x={83} y={60} s={0.8} /></>,
  // ---- Actions ---------------------------------------------------------------------
  act_march: (k) => (
    <><Sky kind="dawn" id={k} /><Mountains y={56} /><Ground y={72} c="#9a8a5a" />
      {[28, 44, 60, 76].map((x) => <Spearman key={x} x={x} y={82} />)}<Banner x={92} y={82} /><Horseman x={120} y={82} /></>
  ),
  act_seaMarch: (k) => <><Sky kind="day" id={k} /><Sea y={58} /><Ship x={70} y={78} s={1.3} /><Spearman x={66} y={70} s={0.6} /><Spearman x={74} y={70} s={0.6} /><path d="M120 58 L160 52 L160 62 Z" fill="#8c7a55" /></>,
  act_sail: (k) => <><Sky kind="day" id={k} /><Clouds /><Sea y={56} /><Ship x={40} y={74} s={0.9} /><Ship x={80} y={80} s={1.1} /><Ship x={124} y={72} s={0.8} /></>,
  act_muster: (k) => <><Sky kind="dawn" id={k} /><Castle x={124} y={66} s={1.2} /><Ground y={72} c="#9a8a5a" /><Banner x={30} y={84} /><Spearman x={50} y={84} /><Spearman x={64} y={86} /><Samurai x={84} y={86} /></>,
  act_fortify: (k) => <><Sky kind="mist" id={k} /><Castle x={80} y={60} s={1.4} /><StoneWall y={84} /><Hammer x={30} y={70} /><Peasant x={128} y={78} /></>,
  act_trade: (k) => <><Sky kind="gold" id={k} /><Sea y={60} /><Ship x={110} y={78} /><path d="M0 60 L60 60 L56 90 L0 90 Z" fill="#8c7a55" /><Merchant x={30} y={76} /><Coins x={50} y={82} n={3} /></>,
  act_develop: (k) => <><Sky kind="green" id={k} /><Ground y={72} c="#9a8a5a" /><House x={50} y={74} s={1.8} /><Anvil x={100} y={80} s={1.2} /><Hammer x={112} y={70} /><Scroll x={136} y={82} s={0.7} /></>,
  act_alliance: (k) => <><Sky kind="dawn" id={k} /><Sun x={80} y={28} /><Ground y={72} c="#b09a6a" /><Clasp x={80} y={58} s={1.3} /><Lord x={40} y={84} c={RED} /><Lord x={120} y={84} c={BLUE} flip /></>,
  act_rest: (k) => <><Sky kind="night" id={k} /><Moon x={124} y={20} /><Ground y={72} c="#3a3a32" /><Tent x={50} y={74} s={1.4} /><Fire x={90} y={80} /><Sake x={110} y={82} /></>,
};


/** The art key for a card or event id: era cards share one scene ("spear_wall_2" → "spear_wall"). */
export function artKey(id: string): string {
  return id.replace(/_[123]$/, '');
}

export function hasArt(id: string): boolean {
  return artKey(id) in SCENES;
}

/** The artwork for a card or event id. */
export function CardArt({ id, title, className }: { id: string; title?: string; className?: string }) {
  const key = artKey(id);
  const scene = SCENES[key];
  if (!scene) return null;
  return <Scene title={title} className={className}>{scene(key)}</Scene>;
}

/** The artwork for an action tile. */
export function ActionArt({ kind, className }: { kind: ActionKind; className?: string }) {
  const key = `act_${kind}`;
  const scene = SCENES[key];
  return scene ? <Scene className={className}>{scene(key)}</Scene> : null;
}

export const ART_KEYS = Object.keys(SCENES);
