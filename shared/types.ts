/**
 * THREADLOCK shared contracts.
 *
 * These types are the single source of truth for the deterministic puzzle engine,
 * the Devvit Web server API and the React client. Anything the client may see is
 * declared here explicitly; anything the server must never leak lives behind
 * `Vault` (server-only) instead of `PublicVault`.
 */

/* -------------------------------------------------------------------------- */
/* Grid + geometry primitives                                                  */
/* -------------------------------------------------------------------------- */

export const GRID_SIZE = 5;
export const TILE_COUNT = GRID_SIZE * GRID_SIZE;
export const TARGET_COUNT = 4;
export const MAX_PROBES = 6;
export const ROW_LETTERS = ['A', 'B', 'C', 'D', 'E'] as const;

export type Direction = 'N' | 'NE' | 'E' | 'SE' | 'S' | 'SW' | 'W' | 'NW';

export type Axis = -1 | 0 | 1;

export interface DirectionVector {
  /** Cardinal/intercardinal key. */
  readonly key: Direction;
  /** Arrow glyph rendered in the UI. */
  readonly symbol: '↑' | '↗' | '→' | '↘' | '↓' | '↙' | '←' | '↖';
  /** Column delta: +1 east, -1 west, 0 none. */
  readonly dx: Axis;
  /** Row delta: +1 south, -1 north, 0 none. */
  readonly dy: Axis;
  /** Human readable label, e.g. "north-east". */
  readonly label: string;
}

export const DIRECTIONS: Readonly<Record<Direction, DirectionVector>> = {
  N: { key: 'N', symbol: '↑', dx: 0, dy: -1, label: 'north' },
  NE: { key: 'NE', symbol: '↗', dx: 1, dy: -1, label: 'north-east' },
  E: { key: 'E', symbol: '→', dx: 1, dy: 0, label: 'east' },
  SE: { key: 'SE', symbol: '↘', dx: 1, dy: 1, label: 'south-east' },
  S: { key: 'S', symbol: '↓', dx: 0, dy: 1, label: 'south' },
  SW: { key: 'SW', symbol: '↙', dx: -1, dy: 1, label: 'south-west' },
  W: { key: 'W', symbol: '←', dx: -1, dy: 0, label: 'west' },
  NW: { key: 'NW', symbol: '↖', dx: -1, dy: -1, label: 'north-west' },
};

/* -------------------------------------------------------------------------- */
/* Vault + tiles                                                               */
/* -------------------------------------------------------------------------- */

export type LockTier = 'CORE' | 'BRIDGE' | 'ECHO' | 'KEYSTONE';

export const LOCK_TIERS: readonly LockTier[] = ['CORE', 'BRIDGE', 'ECHO', 'KEYSTONE'];

export interface TierMeta {
  readonly tier: LockTier;
  /** 1-based discovery badge rendered on locked tiles. */
  readonly order: number;
  readonly badge: string;
  readonly glyph: string;
  readonly clue: string;
  readonly color: string;
}

export const TIER_META: Readonly<Record<LockTier, TierMeta>> = {
  CORE: {
    tier: 'CORE',
    order: 1,
    badge: '#1 CORE',
    glyph: '◈',
    clue: 'The vault core. Locking it stabilises the whole grid.',
    color: '#10B981',
  },
  BRIDGE: {
    tier: 'BRIDGE',
    order: 2,
    badge: '#2 BRIDGE',
    glyph: '▣',
    clue: 'A bridge node. It anchors two resonance clusters at once.',
    color: '#34D399',
  },
  ECHO: {
    tier: 'ECHO',
    order: 3,
    badge: '#3 ECHO',
    glyph: '◉',
    clue: 'An echo node. It repeats the signal of its cluster.',
    color: '#F59E0B',
  },
  KEYSTONE: {
    tier: 'KEYSTONE',
    order: 4,
    badge: '#4 KEYSTONE',
    glyph: '✶',
    clue: 'The keystone. Pull it and the vault opens.',
    color: '#FBBF24',
  },
};

export interface TileLabel {
  /** Row-major index 0..24. */
  readonly index: number;
  /** Chess-style coordinate, A1..E5. */
  readonly coordinate: string;
  /** 0..4, top to bottom. */
  readonly row: number;
  /** 0..4, left to right. */
  readonly column: number;
  /** Crisp 1-2 word concept label. */
  readonly label: string;
  /** Semantic cluster tag shared by exactly five tiles. */
  readonly cluster: string;
}

export interface VaultTarget {
  /** Row-major index of the target tile. */
  readonly index: number;
  readonly tier: LockTier;
}

/** Server-only vault. Never serialise `targets` to an unfinished client. */
export interface Vault {
  readonly vaultKey: string;
  readonly vaultId: string;
  readonly boardId: string;
  readonly title: string;
  readonly subtitle: string;
  readonly theme: string;
  readonly tiles: readonly TileLabel[];
  readonly targets: readonly VaultTarget[];
  /** Deterministic seed used to build the vault. */
  readonly seed: number;
}

export interface PublicVault {
  readonly vaultKey: string;
  readonly vaultId: string;
  readonly boardId: string;
  readonly title: string;
  readonly subtitle: string;
  readonly theme: string;
  readonly tiles: readonly TileLabel[];
  readonly clusterTags: readonly string[];
  readonly maxProbes: number;
  readonly targetCount: number;
}

/* -------------------------------------------------------------------------- */
/* Probes                                                                      */
/* -------------------------------------------------------------------------- */

export type ProbeOutcome = 'LOCKED' | 'RESONANCE' | 'STATIC';

export interface ResonanceProfile {
  /** Probe shares a row with at least one remaining target. */
  readonly row: boolean;
  /** Probe shares a column with at least one remaining target. */
  readonly column: boolean;
  /** Probe shares a semantic cluster with at least one remaining target. */
  readonly cluster: boolean;
  /** Cluster tag of the nearest remaining target, when relevant. */
  readonly clusterTag: string | null;
}

export interface ProbeEvaluation {
  readonly tileIndex: number;
  readonly outcome: ProbeOutcome;
  /** Direction toward the nearest remaining unlocked target (resonance only). */
  readonly direction: Direction | null;
  readonly vector: DirectionVector | null;
  /** Exact Manhattan distance to the nearest remaining unlocked target. */
  readonly distance: number | null;
  /** Tier when the probe is an exact hit. */
  readonly tier: LockTier | null;
  readonly resonance: ResonanceProfile;
}

export interface RecordedProbe {
  readonly tileIndex: number;
  readonly outcome: ProbeOutcome;
  readonly direction: Direction | null;
  readonly distance: number | null;
  readonly tier: LockTier | null;
  /** Epoch milliseconds. */
  readonly at: number;
  /** Tick counter used by the client to replay demo sequences. */
  readonly tick?: number;
}

/* -------------------------------------------------------------------------- */
/* Sessions, profiles, flair                                                   */
/* -------------------------------------------------------------------------- */

export type GameStatus = 'ACTIVE' | 'WON' | 'LOST';

export interface VaultSession {
  readonly vaultKey: string;
  readonly userId: string;
  readonly username: string;
  readonly probes: readonly RecordedProbe[];
  readonly status: GameStatus;
  readonly startedAt: number;
  readonly finishedAt: number | null;
}

export type FlairTierKey = 'INITIATE' | 'SIGNAL_RUNNER' | 'THREADBREAKER' | 'GRAND_CIPHER';

export interface FlairTier {
  readonly key: FlairTierKey;
  readonly label: string;
  readonly emoji: string;
  readonly minStreak: number;
  readonly text: string;
  readonly backgroundColor: string;
  readonly textColor: 'dark' | 'light';
  readonly blurb: string;
}

export const FLAIR_TIERS: readonly FlairTier[] = [
  {
    key: 'INITIATE',
    label: 'Initiate',
    emoji: '🔓',
    minStreak: 0,
    text: '🔓 Initiate',
    backgroundColor: '#1F2937',
    textColor: 'light',
    blurb: 'Vault access granted. Your first lock is waiting.',
  },
  {
    key: 'SIGNAL_RUNNER',
    label: 'Signal Runner',
    emoji: '⚡',
    minStreak: 3,
    text: '⚡ Signal Runner',
    backgroundColor: '#0EA5E9',
    textColor: 'light',
    blurb: 'Three-day streak. You read resonance like a native.',
  },
  {
    key: 'THREADBREAKER',
    label: 'Threadbreaker',
    emoji: '🔥',
    minStreak: 7,
    text: '🔥 Threadbreaker',
    backgroundColor: '#FF4500',
    textColor: 'light',
    blurb: 'Seven days unbroken. The thread bends to you.',
  },
  {
    key: 'GRAND_CIPHER',
    label: 'Grand Cipher',
    emoji: '👑',
    minStreak: 14,
    text: '👑 Grand Cipher',
    backgroundColor: '#F59E0B',
    textColor: 'dark',
    blurb: 'Fourteen days. You are the vault.',
  },
];

export function flairForStreak(streak: number): FlairTier {
  let current = FLAIR_TIERS[0]!;
  for (const tier of FLAIR_TIERS) {
    if (streak >= tier.minStreak) current = tier;
  }
  return current;
}

export interface UserProfile {
  readonly userId: string;
  readonly username: string;
  readonly currentStreak: number;
  readonly bestStreak: number;
  /** UTC date (YYYY-MM-DD) of the last counted daily win. */
  readonly lastWinDay: string | null;
  readonly totalWins: number;
  readonly totalPlays: number;
  readonly flairTier: FlairTierKey;
  readonly snoovatarUrl: string | null;
  readonly updatedAt: number;
}

export interface UserProfileView {
  readonly userId: string;
  readonly username: string;
  readonly currentStreak: number;
  readonly bestStreak: number;
  readonly totalWins: number;
  readonly totalPlays: number;
  readonly flair: FlairTier;
  readonly snoovatarUrl: string;
  readonly nextFlair: FlairTier | null;
  readonly nextFlairIn: number | null;
  readonly isLocalPreview: boolean;
  readonly subreddit: string;
}

/* -------------------------------------------------------------------------- */
/* Telemetry                                                                   */
/* -------------------------------------------------------------------------- */

export interface HeatmapTile {
  readonly index: number;
  readonly count: number;
  /** 0..100, one decimal. */
  readonly percent: number;
}

export interface HeatmapStats {
  readonly vaultKey: string;
  readonly totalProbes: number;
  readonly sessions: number;
  readonly tiles: readonly HeatmapTile[];
  readonly hottestIndex: number | null;
  /** Mean probes used by finished sessions (0 when unknown). */
  readonly averageProbes: number;
}

/** Aliased for consumers that prefer the "telemetry" phrasing. */
export type HeatmapTelemetry = HeatmapStats;

export interface LeaderboardEntry {
  readonly rank: number;
  readonly userId: string;
  readonly username: string;
  readonly streak: number;
  readonly bestStreak: number;
  readonly flair: FlairTier;
  readonly snoovatarUrl: string;
}

/* -------------------------------------------------------------------------- */
/* API payloads                                                                */
/* -------------------------------------------------------------------------- */

export interface VaultOption {
  readonly vaultKey: string;
  readonly label: string;
  readonly dayLabel: string;
  readonly isToday: boolean;
  readonly status: GameStatus;
}

export interface SessionView {
  readonly vaultKey: string;
  readonly probes: readonly RecordedProbe[];
  readonly status: GameStatus;
  readonly remainingProbes: number;
  readonly lockedTiers: readonly LockTier[];
  readonly remainingTargets: number;
  readonly startedAt: number;
  readonly finishedAt: number | null;
  readonly solvedInSeconds: number | null;
}

export interface SolutionTile {
  readonly index: number;
  readonly coordinate: string;
  readonly label: string;
  readonly tier: LockTier;
}

export interface SolutionReveal {
  readonly vaultKey: string;
  readonly vaultId: string;
  readonly status: 'WON' | 'LOST';
  readonly targets: readonly SolutionTile[];
  readonly probeCount: number;
  readonly solvedInSeconds: number;
}

export interface GameConfig {
  readonly maxProbes: number;
  readonly targetCount: number;
  readonly gridSize: number;
  readonly probeTiers: readonly LockTier[];
}

export interface InitResponse {
  readonly mode: 'reddit' | 'local';
  readonly serverTime: number;
  readonly todayKey: string;
  readonly subreddit: string;
  readonly vault: PublicVault;
  readonly session: SessionView;
  readonly profile: UserProfileView;
  readonly heatmap: HeatmapStats;
  readonly leaderboard: readonly LeaderboardEntry[];
  readonly vaults: readonly VaultOption[];
  readonly config: GameConfig;
  readonly percentile: number;
}

export interface ProbeResponse {
  readonly probe: RecordedProbe;
  readonly session: SessionView;
  readonly profile: UserProfileView;
  readonly heatmap: HeatmapStats;
  readonly leaderboard: readonly LeaderboardEntry[];
  readonly solution: SolutionReveal | null;
  readonly message: string;
  readonly flairUpgraded: FlairTier | null;
  readonly percentile: number;
}

export interface ShareCommentResponse {
  readonly text: string;
  readonly posted: boolean;
  readonly commentId: string | null;
  readonly permalink: string | null;
  readonly notice: string;
}

export type DemoScenario =
  | 'seed_community'
  | 'reset_session'
  | 'prime_streak'
  | 'auto_solve_demo';

export interface DemoScenarioResponse {
  readonly scenario: DemoScenario;
  readonly message: string;
  /** Evaluations replayed by the client, in order, to animate the demo. */
  readonly sequence: readonly RecordedProbe[];
  readonly state: InitResponse;
  readonly flairUpgraded: FlairTier | null;
  readonly solution: SolutionReveal | null;
}

export interface ApiError {
  readonly error: string;
  readonly code:
    | 'BAD_REQUEST'
    | 'INVALID_VAULT'
    | 'INVALID_TILE'
    | 'DUPLICATE_PROBE'
    | 'ROUND_COMPLETE'
    | 'NOT_READY'
    | 'INTERNAL';
}

/* -------------------------------------------------------------------------- */
/* Signal card                                                                 */
/* -------------------------------------------------------------------------- */

export type SignalOutcome = 'WON' | 'LOST' | 'ACTIVE';

export interface SignalCardInput {
  readonly vaultId: string;
  readonly status: SignalOutcome;
  readonly probesUsed: number;
  readonly maxProbes: number;
  readonly locks: number;
  readonly targetCount: number;
  readonly solveSeconds: number;
  readonly streak: number;
  readonly percentile: number;
  readonly subreddit: string;
}
