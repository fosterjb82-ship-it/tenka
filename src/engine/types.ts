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
  | 'battle'
  | 'gameOver';

/** A choice the engine is waiting on before the game can continue. */
export type Decision =
  | { type: 'kyotoFirst'; clan: ClanId }
  | { type: 'disband'; clan: ClanId; landUnits: number; ships: number }
  | { type: 'support'; clan: ClanId; battle: number; sides: Side[] }
  | { type: 'reroll'; clan: ClanId; battle: number; side: Side }
  | { type: 'casualties'; clan: ClanId; battle: number; side: Side; count: number }
  | { type: 'retreat'; clan: ClanId; battle: number; options: string[] };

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
  stage: 'support' | 'roll' | 'resolve' | 'rout' | 'finish';
  dice: Record<Side, Die[]>;
  rerolled: Record<Side, boolean>;
  outcome: BattleOutcome | null;
  /** Units destroyed on each side (casualties, routed defenders, no retreat). */
  losses: Record<Side, UnitCounts>;
}

export interface LogEntry {
  year: number;
  season: Season;
  era: number;
  text: string;
}

export type VictoryType = 'domination' | 'shogunate' | 'provinces';

export interface Victory {
  clan: ClanId;
  type: VictoryType;
  reason: string;
}

export interface GameState {
  version: 1;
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
  winner: Victory | null;
  log: LogEntry[];
}

// ---- Actions ---------------------------------------------------------------

export type Action =
  | { type: 'rest'; clan: ClanId }
  | { type: 'muster'; clan: ClanId; province: string; units: UnitCounts }
  | { type: 'fortify'; clan: ClanId; province: string }
  | { type: 'sellRice'; clan: ClanId; money: number }
  | { type: 'kyotoFirst'; clan: ClanId; goFirst: boolean }
  | { type: 'disband'; clan: ClanId; removals: Removal[] }
  /** Land units to an adjacent province. `via`: Takeda cavalry's second step. */
  | { type: 'march'; clan: ClanId; from: string; to: string; units: UnitCounts; via?: string }
  /** Land units through a chain of sea zones holding your ships. */
  | { type: 'seaMarch'; clan: ClanId; from: string; path: string[]; to: string; units: UnitCounts }
  | { type: 'navalMove'; clan: ClanId; from: string; to: string; ships: number }
  /** Answer to a support decision: a side, or null to stay out. */
  | { type: 'support'; clan: ClanId; side: Side | null }
  /** Daimyo reroll: indices into your side's dice ([] to keep them all). */
  | { type: 'reroll'; clan: ClanId; dice: number[] }
  | { type: 'casualties'; clan: ClanId; picks: BattleUnitRef[] }
  | { type: 'retreat'; clan: ClanId; to: string };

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
}

export class EngineError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'EngineError';
  }
}
