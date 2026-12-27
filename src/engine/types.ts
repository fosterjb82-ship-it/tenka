// Core types for the Tenka rules engine.
// The engine is pure TypeScript with no UI imports. GameState is one plain,
// JSON-serializable object; every change goes through applyAction().

export type ClanId = 'oda' | 'tokugawa' | 'takeda' | 'uesugi' | 'mori' | 'shimazu';
export const NEUTRAL = 'neutral' as const;
export type Owner = ClanId | typeof NEUTRAL;

export type UnitType = 'ashigaru' | 'samurai' | 'cavalry' | 'arquebusier' | 'ship' | 'daimyo';
export const UNIT_TYPES: readonly UnitType[] = ['ashigaru', 'samurai', 'cavalry', 'arquebusier', 'ship', 'daimyo'];
export const LAND_UNIT_TYPES: readonly UnitType[] = ['ashigaru', 'samurai', 'cavalry', 'arquebusier', 'daimyo'];

export type Season = 'spring' | 'summer' | 'autumn' | 'winter';
export type Difficulty = 'easy' | 'normal' | 'hard';

/** Unit counts by type. Missing keys mean zero. */
export type UnitCounts = Partial<Record<UnitType, number>>;

/** One owner's units in a location, split into ready (standing) and routed (tipped). */
export interface Force {
  ready: UnitCounts;
  routed: UnitCounts;
}

export type Forces = Partial<Record<Owner, Force>>;

export interface ProvinceState {
  /** Last clan to occupy it alone; 'neutral' for a neutral garrison; null if nobody has taken it. */
  controller: Owner | null;
  /** Castle fortify level (0 for provinces without a castle). */
  fortify: number;
  forces: Forces;
}

export interface SeaZoneState {
  forces: Forces;
}

export interface ClanState {
  id: ClanId;
  /** Who plays this clan. Metadata for the UI and AI driver only: rules code never branches on it. */
  controller: 'human' | 'ai';
  difficulty: Difficulty | null;
  /** Harvest income multiplier (AI difficulty); 1 for humans. */
  incomeMultiplier: number;
  rice: number;
  money: number;
  /** Free 2-rice-for-1-money sale already used this season. */
  soldRiceThisSeason: boolean;
  /** Unit types unlocked by cards/events (e.g. arquebusier). */
  unlocked: UnitType[];
  ally: ClanId | null;
  /** Can't form alliances until this era (betrayal). 0 = not barred. */
  allianceBarredUntilEra: number;
  /** Daimyo killed: returns next Spring (M2). */
  daimyoAwaitingReturn: boolean;
  /** No castle to return the daimyo to: out of the race for Kyoto, keeps playing. */
  outOfKyotoRace: boolean;

  // ---- Cards (M3) ----
  /** Card ids in hand (secret from other players). Duplicates are separate copies. */
  hand: string[];
  /** Upgrade cards in play. */
  upgrades: string[];
  /** Battles won as attacker or defender this era (Proven in Battle). */
  battlesWon: number;
  /** Beat the clan with the most provinces in a battle this era (Humble the Mighty). */
  beatLeader: boolean;
  /** Had units next to Kyoto at the end of a season this era (Envoy to the Capital). */
  envoyReady: boolean;
  /** Seasons in a row in the current alliance (Years as a Hostage). */
  allianceSeasons: number;
  /** Extra dice for the next battle in Kyoto (Envoy to the Capital). */
  kyotoDice: number;
}

/** Which optional systems a game uses. Tests of the core rules switch them off. */
export interface GameOptions {
  cards: boolean;
  events: boolean;
}

export interface MarketSlot {
  card: string;
  price: number;
}

export interface DraftState {
  /** Picks made so far (each clan keeps one per pick). */
  picks: number;
  /** The packet each clan is choosing from now. */
  packets: Partial<Record<ClanId, string[]>>;
  /** This pick's choices, applied together once every clan has chosen. */
  chosen: Partial<Record<ClanId, string>>;
}

/** Temporary effects from events, each with its own lifetime. */
export interface Modifiers {
  /** Cleared at the start of each season. */
  season: {
    noMarchInto: string[];
    noSea: boolean;
    /** Ashigaru cost no rice, up to this many per Muster. */
    peasantLevy: number;
    marketDiscount: number;
    /** Up to this many samurai per Muster may be paid in money instead of rice. */
    roninForHire: number;
    harshWinter: number;
    upkeepDiscount: number;
    famine: boolean;
  };
  /** Cleared after the next Harvest. */
  harvest: { riceProvinceBonus: number; ricePenalty: number };
  /** Cleared when the year ends. */
  year: { tradeBonus: number };
  /** Moved into `season` at the start of next Spring. */
  nextSpring: { noMarchInto: string[] };
}

export interface EventState {
  decks: Record<Season, string[]>;
  discards: Record<Season, string[]>;
  /** This season's event card. */
  current: string | null;
}

export type Step =
  | 'seasonStart'
  | 'kyotoChoice'
  | 'event'
  | 'actions'
  | 'harvest'
  | 'upkeep'
  | 'winterTurmoil'
  | 'alliances'
  | 'seasonEnd'
  | 'eraEnd'
  | 'eraStart'
  | 'draft'
  | 'battle'
  | 'gameOver';

/** A choice the engine is waiting on before the game can continue. */
export type Decision =
  | { type: 'kyotoFirst'; clan: ClanId }
  | { type: 'disband'; clan: ClanId; landUnits: number; ships: number }
  | { type: 'support'; clan: ClanId; battle: number; sides: Side[] }
  | { type: 'reroll'; clan: ClanId; battle: number; side: Side }
  | { type: 'casualties'; clan: ClanId; battle: number; side: Side; count: number }
  | { type: 'retreat'; clan: ClanId; battle: number; options: string[] }
  | { type: 'draftPick'; clan: ClanId; pick: number }
  | { type: 'tactic'; clan: ClanId; battle: number; side: Side }
  | { type: 'keepCard'; clan: ClanId }
  | { type: 'allianceOffer'; clan: ClanId; from: ClanId }
  | { type: 'allianceExit'; clan: ClanId };

// ---- Battles ---------------------------------------------------------------

export type Side = 'attacker' | 'defender';

/** Where the attacking army is held while a battle is fought. */
export const ARMY = 'army' as const;

/** One die in a battle. */
export interface Die {
  owner: Owner;
  /** The unit that rolled it ('daimyo' for a daimyo's bonus dice). */
  unit: UnitType;
  face: number;
}

/** Units taking part in a battle, by owner, place and type. */
export interface BattleUnitRef {
  owner: Owner;
  /** Province or sea zone id, or ARMY for the attacking army. */
  location: string;
  unit: UnitType;
  routed: boolean;
  count: number;
}

export interface BattleOutcome {
  /** Hits + casualties after guards and castle, per side. */
  score: Record<Side, number>;
  /** Uncancelled casualties each side inflicts on the other. */
  kills: Record<Side, number>;
  winner: Side;
}

/** One clan's (or the garrison's) troops in a battle, as they stood when the dice were rolled. */
export interface BattleForce {
  owner: Owner;
  side: Side;
  /** Ready units that fight. */
  units: UnitCounts;
  /** Units already routed in the battle's place (they don't roll but can fall). */
  routed: UnitCounts;
  /** Brought in as support from next door. */
  support: boolean;
  /** Its dice were cancelled (Turncoat). */
  silenced: boolean;
}

export interface Battle {
  id: number;
  kind: 'land' | 'naval';
  /** Province (land) or sea zone (naval) being fought over. */
  location: string;
  attacker: ClanId;
  defender: Owner;
  /** Where the attacking army came from (it returns there, routed, if it loses). */
  origin: string;
  bySea: boolean;
  /** The attacking army, held off the board until the battle ends. */
  army: UnitCounts;
  supporters: { clan: ClanId; side: Side }[];
  stage: 'support' | 'tactics' | 'roll' | 'resolve' | 'rout' | 'finish';
  /** Tactic card each side played (null: none), revealed before the roll. */
  tactics: Record<Side, string | null>;
  /** Tactics cancelled by the other side's card. */
  cancelled: Side[];
  /** Supporters whose dice are cancelled (Turncoat). */
  silenced: ClanId[];
  /** Units routed by this battle and where they ended up (Ruthless Pursuit). */
  routed: BattleUnitRef[];
  dice: Record<Side, Die[]>;
  rerolled: Record<Side, boolean>;
  outcome: BattleOutcome | null;
  /** Units destroyed on each side (casualties, routed defenders, no retreat). */
  losses: Record<Side, UnitCounts>;
  /** Who stood on each side when the dice were rolled (missing in older saves). */
  lineup?: BattleForce[];
  /** What each side's tactic card did, for people (missing in older saves). */
  tacticLog?: Record<Side, string[]>;
  /** Units destroyed, by owner (missing in older saves). */
  fallen?: { owner: Owner; unit: UnitType; count: number }[];
}

export interface LogEntry {
  year: number;
  season: Season;
  era: number;
  text: string;
  /** What happened, for summaries (the text says it for people). */
  note?: LogNote;
}

/** A significant moment, attached to its log line. */
export type LogNote =
  | { kind: 'capture'; clan: Owner | null; from: Owner | null; place: string; castle: boolean }
  | { kind: 'battle'; place: string; attacker: ClanId; defender: Owner; winner: Owner }
  | { kind: 'develop'; clan: ClanId; card: string }
  | { kind: 'agenda'; clan: ClanId; card: string }
  | { kind: 'alliance'; clan: ClanId; other: ClanId }
  | { kind: 'betrayal'; clan: ClanId; other: ClanId }
  | { kind: 'daimyoKilled'; clan: ClanId }
  | { kind: 'era'; era: number }
  | { kind: 'event'; event: string }
  | { kind: 'eraEnd'; era: number; standings: { clan: ClanId; provinces: number; castles: number }[]; kyoto: Owner | null }
  | { kind: 'victory'; clan: ClanId; type: VictoryType };

export type VictoryType = 'domination' | 'shogunate' | 'provinces';

export interface Victory {
  clan: ClanId;
  type: VictoryType;
  reason: string;
}

export interface GameState {
  version: 2;
  options: GameOptions;
  seed: number;
  /** Current RNG state (mulberry32). */
  rng: number;

  /** Clans in seat (clockwise) order. */
  seats: ClanId[];
  clans: Partial<Record<ClanId, ClanState>>;

  provinces: Record<string, ProvinceState>;
  seaZones: Record<string, SeaZoneState>;

  era: number;
  year: number;
  seasonIndex: number;
  /** Seat index of this season's first player before any Kyoto choice. */
  firstSeat: number;
  /** This season's turn order. */
  order: ClanId[];
  /** Action round (month) within the season, 0-based. */
  round: number;
  /** Index into order of the clan whose action it is. */
  turnIndex: number;
  step: Step;

  turmoil: number;
  /** Turmoil hit the max this season: the era ends when the season ends. */
  eraEnding: boolean;
  /** Destroyed units waiting on the Fallen pile; they rejoin their pools when it empties. */
  fallen: Partial<Record<ClanId, UnitCounts>>;
  battle: Battle | null;
  /** The most recent finished battle, as it ended (for battle reports). */
  lastBattle: Battle | null;
  nextBattleId: number;

  pending: Decision[];

  // ---- Cards and events (M3) ----
  market: MarketSlot[];
  draft: DraftState | null;
  events: EventState;
  mods: Modifiers;

  winner: Victory | null;
  log: LogEntry[];
}

// ---- Actions ---------------------------------------------------------------

/** Any action. `why`: a short reason an AI gives, written to the log with the action. */
/** One group of a March: where it goes (Takeda cavalry may pass `via`). */
export interface MarchLeg {
  to: string;
  units: UnitCounts;
  via?: string;
}

export type Action = ActionBody & { why?: string };

export type ActionBody =
  | { type: 'rest'; clan: ClanId }
  /** `ronin`: samurai paid in money instead of rice (Ronin for Hire). */
  | { type: 'muster'; clan: ClanId; province: string; units: UnitCounts; ronin?: number }
  | { type: 'fortify'; clan: ClanId; province: string }
  | { type: 'sellRice'; clan: ClanId; money: number }
  | { type: 'kyotoFirst'; clan: ClanId; goFirst: boolean }
  | { type: 'disband'; clan: ClanId; removals: Removal[] }
  /** Land units to an adjacent province. `via`: Takeda cavalry's second step. */
  /** A March; `also` sends more groups from the same province elsewhere (at most one of all the moves may start a battle). */
  | { type: 'march'; clan: ClanId; from: string; to: string; units: UnitCounts; via?: string; also?: MarchLeg[] }
  /** Land units through a chain of sea zones holding your ships. */
  | { type: 'seaMarch'; clan: ClanId; from: string; path: string[]; to: string; units: UnitCounts }
  | { type: 'navalMove'; clan: ClanId; from: string; to: string; ships: number }
  /** Answer to a support decision: a side, or null to stay out. */
  | { type: 'support'; clan: ClanId; side: Side | null }
  /** Daimyo reroll: indices into your side's dice ([] to keep them all). */
  | { type: 'reroll'; clan: ClanId; dice: number[] }
  | { type: 'casualties'; clan: ClanId; picks: BattleUnitRef[] }
  | { type: 'retreat'; clan: ClanId; to: string }
  | { type: 'draftPick'; clan: ClanId; card: string }
  /** Answer to a tactic decision: a card from hand, or null to play none. */
  | { type: 'tactic'; clan: ClanId; card: string | null }
  | { type: 'keepCard'; clan: ClanId; card: string | null }
  | { type: 'allianceOffer'; clan: ClanId; accept: boolean }
  | { type: 'allianceExit'; clan: ClanId; leave: boolean }
  /** Buy market card `index`. */
  | { type: 'trade'; clan: ClanId; index: number }
  /** Play an upgrade from hand. */
  | { type: 'develop'; clan: ClanId; card: string }
  | { type: 'proposeAlliance'; clan: ClanId; target: ClanId }
  /** Reveal a completed agenda (free action). Extra fields for rewards that need a choice. */
  | { type: 'playAgenda'; clan: ClanId; card: string; province?: string; marketIndex?: number; target?: ClanId };

export interface Removal {
  /** Province id or sea zone id. */
  location: string;
  unit: UnitType;
  count: number;
  /** Remove routed units instead of ready ones. */
  routed?: boolean;
}

// ---- Setup -----------------------------------------------------------------

export interface PlayerSetup {
  clan: ClanId;
  controller: 'human' | 'ai';
  /** AI difficulty; ignored for humans. */
  difficulty?: Difficulty;
}

export interface GameConfig {
  seed: number;
  players: PlayerSetup[];
  /** Defaults: everything on. */
  options?: Partial<GameOptions>;
}

export class EngineError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'EngineError';
  }
}
