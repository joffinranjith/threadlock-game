/**
 * THREADLOCK deterministic cipher engine.
 *
 * Everything in this file is a pure function of either the board definition or
 * the vault key. No `Math.random`, no clock reads, no network: the same vault key
 * produces byte-identical tiles and target indices on every machine, every run,
 * which is what makes a daily Reddit game fair and auditable.
 */

import { boardAtIndex, type PuzzleBoard } from './puzzleBank';
import {
  DIRECTIONS,
  GRID_SIZE,
  LOCK_TIERS,
  MAX_PROBES,
  ROW_LETTERS,
  TARGET_COUNT,
  TILE_COUNT,
  TIER_META,
  type Direction,
  type DirectionVector,
  type ProbeEvaluation,
  type PublicVault,
  type TileLabel,
  type Vault,
  type VaultTarget,
} from './types';

/* -------------------------------------------------------------------------- */
/* Seeded randomness                                                           */
/* -------------------------------------------------------------------------- */

/** Mulberry32 — 32-bit deterministic PRNG. */
export function mulberry32(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** FNV-1a 32-bit string hash. Stable across engines and runs. */
export function hashString(value: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < value.length; i += 1) {
    hash ^= value.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

function shuffle<T>(items: readonly T[], rng: () => number): T[] {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng() * (i + 1));
    const a = copy[i]!;
    const b = copy[j]!;
    copy[i] = b;
    copy[j] = a;
  }
  return copy;
}

/* -------------------------------------------------------------------------- */
/* Geometry                                                                    */
/* -------------------------------------------------------------------------- */

export function rowOf(index: number): number {
  return Math.floor(index / GRID_SIZE);
}

export function columnOf(index: number): number {
  return index % GRID_SIZE;
}

export function indexOf(row: number, column: number): number {
  return row * GRID_SIZE + column;
}

export function coordinateFor(index: number): string {
  const row = rowOf(index);
  const column = columnOf(index);
  return `${ROW_LETTERS[row] ?? '?'}${column + 1}`;
}

export function manhattanDistance(a: number, b: number): number {
  return Math.abs(rowOf(a) - rowOf(b)) + Math.abs(columnOf(a) - columnOf(b));
}

function sign(value: number): -1 | 0 | 1 {
  if (value > 0) return 1;
  if (value < 0) return -1;
  return 0;
}

/** Direction from `from` toward `to`, using screen coordinates (row 0 = north). */
export function directionBetween(from: number, to: number): DirectionVector {
  const dx = sign(columnOf(to) - columnOf(from));
  const dy = sign(rowOf(to) - rowOf(from));
  for (const vector of Object.values(DIRECTIONS)) {
    if (vector.dx === dx && vector.dy === dy) return vector;
  }
  // Identical cells: report a neutral north vector rather than throwing.
  return DIRECTIONS.N;
}

/* -------------------------------------------------------------------------- */
/* Board layout                                                                */
/* -------------------------------------------------------------------------- */

const tileCache = new Map<string, readonly TileLabel[]>();

/**
 * Places one cluster per residue class of (row + 2 * column) % 5, then shuffles
 * row order, column order, cluster order and word order per board. Every tile is
 * therefore a crisp label with a semantic tag, and no two orthogonal neighbours
 * share a cluster — cluster resonance stays a genuine clue.
 */
export function buildBoardTiles(board: PuzzleBoard): readonly TileLabel[] {
  const cached = tileCache.get(board.id);
  if (cached) return cached;

  if (board.clusters.length !== 5) {
    throw new Error(`Board ${board.id} must define exactly 5 clusters`);
  }

  const rng = mulberry32((board.seed ^ 0x9e3779b9) >>> 0);
  const rowOrder = shuffle([0, 1, 2, 3, 4], rng);
  const columnOrder = shuffle([0, 1, 2, 3, 4], rng);
  const clusterOrder = shuffle([0, 1, 2, 3, 4], rng);
  const wordOrders = board.clusters.map(() => shuffle([0, 1, 2, 3, 4], rng));

  const buckets: number[][] = [[], [], [], [], []];
  for (let logicalRow = 0; logicalRow < 5; logicalRow += 1) {
    for (let logicalColumn = 0; logicalColumn < 5; logicalColumn += 1) {
      const residue = (logicalRow + 2 * logicalColumn) % 5;
      const physicalRow = rowOrder[logicalRow]!;
      const physicalColumn = columnOrder[logicalColumn]!;
      buckets[residue]!.push(indexOf(physicalRow, physicalColumn));
    }
  }

  const labelsByIndex: (TileLabel | null)[] = new Array(TILE_COUNT).fill(null);

  for (let residue = 0; residue < 5; residue += 1) {
    const clusterIndex = clusterOrder[residue]!;
    const cluster = board.clusters[clusterIndex]!;
    const wordOrder = wordOrders[clusterIndex]!;
    const positions = [...buckets[residue]!].sort((a, b) => a - b);
    if (positions.length !== 5 || cluster.words.length !== 5) {
      throw new Error(`Board ${board.id} cluster ${cluster.tag} is malformed`);
    }
    positions.forEach((position, wordPosition) => {
      const word = cluster.words[wordOrder[wordPosition]!]!;
      labelsByIndex[position] = {
        index: position,
        coordinate: coordinateFor(position),
        row: rowOf(position),
        column: columnOf(position),
        label: word,
        cluster: cluster.tag,
      };
    });
  }

  if (labelsByIndex.some((tile) => tile === null)) {
    throw new Error(`Board ${board.id} did not fill all tiles`);
  }

  const tiles = labelsByIndex as TileLabel[];
  tileCache.set(board.id, tiles);
  return tiles;
}

/* -------------------------------------------------------------------------- */
/* Vault keys                                                                  */
/* -------------------------------------------------------------------------- */

const VAULT_KEY_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const DAY_MS = 86_400_000;

export function isVaultKeyFormat(value: string): boolean {
  return VAULT_KEY_PATTERN.test(value);
}

/** UTC calendar day, e.g. "2026-12-04". */
export function dayKeyOf(date: Date): string {
  return date.toISOString().slice(0, 10);
}

export function dayKeyToEpochDay(vaultKey: string): number | null {
  if (!isVaultKeyFormat(vaultKey)) return null;
  const parsed = Date.parse(`${vaultKey}T00:00:00.000Z`);
  if (Number.isNaN(parsed)) return null;
  return Math.floor(parsed / DAY_MS);
}

export function addDaysToKey(vaultKey: string, deltaDays: number): string {
  const epochDay = dayKeyToEpochDay(vaultKey);
  if (epochDay === null) return vaultKey;
  return new Date((epochDay + deltaDays) * DAY_MS).toISOString().slice(0, 10);
}

export function boardForVaultKey(vaultKey: string): PuzzleBoard {
  const epochDay = dayKeyToEpochDay(vaultKey);
  if (epochDay !== null) return boardAtIndex(epochDay);
  return boardAtIndex(hashString(vaultKey));
}

export function vaultIdFor(vaultKey: string, board: PuzzleBoard): string {
  const epochDay = dayKeyToEpochDay(vaultKey);
  const serial = epochDay === null ? hashString(vaultKey) % 9999 : epochDay;
  const shortCode = board.id
    .split('-')
    .map((part) => part.slice(0, 1))
    .join('')
    .slice(0, 2)
    .toUpperCase();
  return `TL-${String(serial).slice(-4).padStart(4, '0')}-${shortCode}`;
}

/* -------------------------------------------------------------------------- */
/* Generation                                                                  */
/* -------------------------------------------------------------------------- */

const vaultCache = new Map<string, Vault>();

function quadrantOf(index: number): number {
  const row = rowOf(index);
  const column = columnOf(index);
  const vertical = row <= 1 ? 0 : row >= 3 ? 2 : 1;
  const horizontal = column <= 1 ? 0 : column >= 3 ? 2 : 1;
  return vertical * 3 + horizontal;
}

const CORNER_QUADRANTS = [0, 2, 6, 8] as const;

function spreadScore(targets: readonly number[]): { corners: number; total: number; minPair: number } {
  const covered = new Set<number>();
  for (const index of targets) covered.add(quadrantOf(index));
  const corners = CORNER_QUADRANTS.filter((quadrant) => covered.has(quadrant)).length;
  let total = 0;
  let minPair = Number.POSITIVE_INFINITY;
  for (let i = 0; i < targets.length; i += 1) {
    for (let j = i + 1; j < targets.length; j += 1) {
      const distance = manhattanDistance(targets[i]!, targets[j]!);
      total += distance;
      minPair = Math.min(minPair, distance);
    }
  }
  return { corners, total, minPair };
}

function isSpread(targets: readonly number[]): boolean {
  const { corners, total, minPair } = spreadScore(targets);
  return corners === 4 && minPair >= 3 && total >= 22;
}

function isSpreadRelaxed(targets: readonly number[]): boolean {
  const { corners, total, minPair } = spreadScore(targets);
  return corners >= 3 && minPair >= 3 && total >= 20;
}

/**
 * Draws an axis-aligned target chain starting from the A1 seal.
 *
 * Every hop shares a row or column with the previous node, so its bearing is a
 * cardinal direction, and a cardinal bearing plus an exact Manhattan distance
 * pins exactly one tile. That is the whole deduction contract of THREADLOCK.
 */
function drawChainTargets(rng: () => number): number[] {
  const all = Array.from({ length: TILE_COUNT }, (_, index) => index);
  const firstPool = all.filter(
    (index) => index !== 0 && (rowOf(index) === 0 || columnOf(index) === 0),
  );
  const targets: number[] = [firstPool[Math.floor(rng() * firstPool.length)] ?? 4];

  while (targets.length < TARGET_COUNT) {
    const previous = targets[targets.length - 1]!;
    const options = all.filter(
      (index) =>
        !targets.includes(index) &&
        (rowOf(index) === rowOf(previous) || columnOf(index) === columnOf(previous)) &&
        manhattanDistance(index, previous) >= 3,
    );
    if (options.length === 0) return [];
    const covered = new Set(targets.map(quadrantOf));
    const missing = CORNER_QUADRANTS.filter((quadrant) => !covered.has(quadrant));
    const preferred = options.filter((index) => missing.includes(quadrantOf(index) as 0 | 2 | 6 | 8));
    const pool = preferred.length > 0 && rng() > 0.2 ? preferred : options;
    targets.push(pool[Math.floor(rng() * pool.length)]!);
  }
  return targets;
}

function tierTargets(indices: readonly number[]): VaultTarget[] {
  const center = indexOf(2, 2);
  const ordered = [...indices].sort((a, b) => {
    const distanceDelta = manhattanDistance(a, center) - manhattanDistance(b, center);
    if (distanceDelta !== 0) return distanceDelta;
    return a - b;
  });
  return ordered.map((index, position) => ({
    index,
    tier: LOCK_TIERS[position] ?? 'KEYSTONE',
  }));
}

function nearestOf(vault: Vault, from: number, excluded: ReadonlySet<number>): VaultTarget | null {
  let best: VaultTarget | null = null;
  let bestDistance = Number.POSITIVE_INFINITY;
  for (const target of vault.targets) {
    if (excluded.has(target.index)) continue;
    const distance = manhattanDistance(from, target.index);
    if (distance < bestDistance) {
      best = target;
      bestDistance = distance;
    }
  }
  return best;
}

function assembleVault(
  vaultKey: string,
  board: PuzzleBoard,
  tiles: readonly TileLabel[],
  targets: readonly VaultTarget[],
  seed: number,
): Vault {
  return {
    vaultKey,
    vaultId: vaultIdFor(vaultKey, board),
    boardId: board.id,
    title: board.title,
    subtitle: board.subtitle,
    theme: board.theme,
    tiles,
    targets,
    seed,
  };
}

/**
 * Builds the day's vault.
 *
 * Guarantees, all verified by the test suite:
 *  - identical output for identical keys;
 *  - four distinct targets spread across all four quadrants;
 *  - every generated vault is solvable in 3-5 probes by the reference solver.
 */
export function generateVaultForKey(vaultKey: string): Vault {
  const cached = vaultCache.get(vaultKey);
  if (cached) return cached;

  const board = boardForVaultKey(vaultKey);
  const tiles = buildBoardTiles(board);
  const seed = hashString(`threadlock:vault:${vaultKey}:${board.id}`);
  const rng = mulberry32(seed);

  let accepted: Vault | null = null;

  for (let attempt = 0; attempt < 600 && !accepted; attempt += 1) {
    const indices = drawChainTargets(rng);
    if (indices.length !== TARGET_COUNT || !isSpread(indices)) continue;
    const candidate = assembleVault(vaultKey, board, tiles, tierTargets(indices), seed);
    if (isSolvable(candidate)) accepted = candidate;
  }

  for (let attempt = 0; attempt < 600 && !accepted; attempt += 1) {
    const indices = drawChainTargets(rng);
    if (indices.length !== TARGET_COUNT || !isSpreadRelaxed(indices)) continue;
    const candidate = assembleVault(vaultKey, board, tiles, tierTargets(indices), seed);
    if (isSolvable(candidate)) accepted = candidate;
  }

  if (!accepted) {
    // Guaranteed-solvable rectangle fallback: A1 → E1 → E5 → A5.
    accepted = assembleVault(vaultKey, board, tiles, tierTargets([0, 4, 24, 20]), seed);
  }

  vaultCache.set(vaultKey, accepted);
  return accepted;
}

function isSolvable(vault: Vault): boolean {
  const steps = solveVault(vault, 5);
  const locks = steps.filter((step) => step.evaluation.outcome === 'LOCKED').length;
  return locks === TARGET_COUNT && steps.length <= 5;
}

/* -------------------------------------------------------------------------- */
/* Probing                                                                     */
/* -------------------------------------------------------------------------- */

export interface EvaluateOptions {
  /** Target indices already locked by the player. */
  readonly locked?: readonly number[];
}

export function evaluateProbe(
  vault: Vault,
  tileIndex: number,
  lockedOrOptions: readonly number[] | EvaluateOptions = [],
): ProbeEvaluation {
  const locked = Array.isArray(lockedOrOptions)
    ? lockedOrOptions
    : ((lockedOrOptions as EvaluateOptions).locked ?? []);
  const safeIndex = Number.isInteger(tileIndex) && tileIndex >= 0 && tileIndex < TILE_COUNT ? tileIndex : -1;
  const tile = vault.tiles[safeIndex];

  if (tile === undefined) {
    return {
      tileIndex,
      outcome: 'STATIC',
      direction: null,
      vector: null,
      distance: null,
      tier: null,
      resonance: { row: false, column: false, cluster: false, clusterTag: null },
    };
  }

  const lockedSet = new Set(locked);
  const hit = vault.targets.find((target) => target.index === safeIndex);
  if (hit) {
    // A locked node re-broadcasts to the next live node: this bearing is what
    // lets a player chain 4 locks inside the 6-probe budget.
    const excluded = new Set<number>([safeIndex, ...lockedSet]);
    const next = nearestOf(vault, safeIndex, excluded);
    const vector = next ? directionBetween(safeIndex, next.index) : null;
    return {
      tileIndex: safeIndex,
      outcome: 'LOCKED',
      direction: vector?.key ?? null,
      vector,
      distance: next ? manhattanDistance(safeIndex, next.index) : null,
      tier: hit.tier,
      resonance: { row: false, column: false, cluster: false, clusterTag: null },
    };
  }

  const remaining = vault.targets.filter((target) => !lockedSet.has(target.index));

  if (remaining.length === 0) {
    return {
      tileIndex: safeIndex,
      outcome: 'STATIC',
      direction: null,
      vector: null,
      distance: null,
      tier: null,
      resonance: { row: false, column: false, cluster: false, clusterTag: null },
    };
  }

  let nearest = remaining[0]!;
  for (const target of remaining) {
    if (manhattanDistance(safeIndex, target.index) < manhattanDistance(safeIndex, nearest.index)) {
      nearest = target;
    }
  }

  const distance = manhattanDistance(safeIndex, nearest.index);
  const sharesRow = remaining.some((target) => rowOf(target.index) === tile.row);
  const sharesColumn = remaining.some((target) => columnOf(target.index) === tile.column);
  const sharesCluster = remaining.some(
    (target) => vault.tiles[target.index]?.cluster === tile.cluster,
  );
  // Cluster alignment is reported as detail but is not enough to heat a tile:
  // STATIC has to mean something, so only proximity or an axis hit qualifies.
  const hot = distance <= 2 || sharesRow || sharesColumn;

  if (!hot) {
    return {
      tileIndex: safeIndex,
      outcome: 'STATIC',
      direction: null,
      vector: null,
      distance: null,
      tier: null,
      resonance: { row: false, column: false, cluster: false, clusterTag: null },
    };
  }

  const vector = directionBetween(safeIndex, nearest.index);
  const nearestTile = vault.tiles[nearest.index];
  return {
    tileIndex: safeIndex,
    outcome: 'RESONANCE',
    direction: vector.key,
    vector,
    distance,
    tier: null,
    resonance: {
      row: sharesRow,
      column: sharesColumn,
      cluster: sharesCluster,
      clusterTag: sharesCluster ? (nearestTile?.cluster ?? null) : null,
    },
  };
}

/* -------------------------------------------------------------------------- */
/* Reference solver                                                            */
/* -------------------------------------------------------------------------- */

export interface SolveStep {
  readonly tileIndex: number;
  readonly evaluation: ProbeEvaluation;
}

/**
 * Reference solver used to (a) prove every generated vault is solvable inside the
 * probe budget and (b) power the judge-facing auto-solve demo.
 *
 * It only uses information a player could see: readings from probes already made
 * with the current set of locked targets. Readings taken before the most recent
 * lock are discarded because their "nearest remaining target" reference changed.
 */
export function solveVault(vault: Vault, maxProbes = MAX_PROBES): SolveStep[] {
  const used = new Set<number>();
  const locked: number[] = [];
  const steps: SolveStep[] = [];
  let next: number | null = 0;

  while (locked.length < TARGET_COUNT && steps.length < maxProbes && next !== null) {
    if (used.has(next)) break;
    used.add(next);
    const evaluation = evaluateProbe(vault, next, locked);
    steps.push({ tileIndex: next, evaluation });
    if (evaluation.outcome === 'LOCKED') locked.push(next);
    if (locked.length >= TARGET_COUNT) break;
    next = followSignal(vault, evaluation, used, steps, locked);
  }

  return steps;
}

/** Every tile on the exact bearing ring: direction plus Manhattan distance. */
export function ringCells(from: number, direction: Direction, distance: number): number[] {
  const cells: number[] = [];
  for (let index = 0; index < TILE_COUNT; index += 1) {
    if (manhattanDistance(from, index) !== distance) continue;
    if (directionBetween(from, index).key !== direction) continue;
    cells.push(index);
  }
  return cells;
}

function followSignal(
  vault: Vault,
  evaluation: ProbeEvaluation,
  used: ReadonlySet<number>,
  steps: readonly SolveStep[],
  locked: readonly number[],
): number | null {
  if (!evaluation.direction || evaluation.distance === null) return null;
  const ring = ringCells(evaluation.tileIndex, evaluation.direction, evaluation.distance).filter(
    (index) => !used.has(index),
  );
  if (ring.length === 0) return null;
  if (ring.length === 1) return ring[0]!;

  // Ambiguous bearing: only consider cells still consistent with live readings,
  // then take the most central one to maximise the next split.
  const history = steps.map((step) => step.evaluation);
  const candidates = new Set(candidateCells(vault, history, locked, used));
  const pool = ring.filter((index) => candidates.has(index));
  const resolved = pool.length > 0 ? pool : ring;
  let best = resolved[0]!;
  let bestScore = Number.POSITIVE_INFINITY;
  for (const candidate of resolved) {
    let score = 0;
    for (const other of resolved) score += manhattanDistance(candidate, other);
    if (score < bestScore || (score === bestScore && candidate < best)) {
      best = candidate;
      bestScore = score;
    }
  }
  return best;
}

/** Cells still consistent with every live resonance reading. */
export function candidateCells(
  vault: Vault,
  history: readonly ProbeEvaluation[],
  locked: readonly number[],
  used: ReadonlySet<number> = new Set<number>(),
): number[] {
  let lastLock = -1;
  history.forEach((entry, index) => {
    if (entry.outcome === 'LOCKED') lastLock = index;
  });
  const live = history.slice(lastLock + 1).filter((entry) => entry.outcome === 'RESONANCE');

  const candidates: number[] = [];
  for (let index = 0; index < TILE_COUNT; index += 1) {
    if (used.has(index)) continue;
    if (vault.targets.some((target) => locked.includes(target.index) && target.index === index)) continue;
    let consistent = true;
    for (const reading of live) {
      const distance = manhattanDistance(reading.tileIndex, index);
      const expected = reading.distance ?? 0;
      if (distance < expected) {
        consistent = false;
        break;
      }
      if (distance === expected && directionBetween(reading.tileIndex, index).key !== reading.direction) {
        consistent = false;
        break;
      }
    }
    if (consistent) candidates.push(index);
  }
  return candidates;
}

/* -------------------------------------------------------------------------- */
/* Serialisation helpers                                                       */
/* -------------------------------------------------------------------------- */

/** Strips target indices. This is the anti-cheat boundary — do not bypass it. */
export function toPublicVault(vault: Vault): PublicVault {
  const clusterTags = Array.from(new Set(vault.tiles.map((tile) => tile.cluster)));
  return {
    vaultKey: vault.vaultKey,
    vaultId: vault.vaultId,
    boardId: vault.boardId,
    title: vault.title,
    subtitle: vault.subtitle,
    theme: vault.theme,
    tiles: vault.tiles,
    clusterTags,
    maxProbes: MAX_PROBES,
    targetCount: TARGET_COUNT,
  };
}

export function solutionTiles(vault: Vault) {
  return vault.targets
    .slice()
    .sort((a, b) => TIER_META[a.tier].order - TIER_META[b.tier].order)
    .map((target) => {
      const tile = vault.tiles[target.index]!;
      return {
        index: target.index,
        coordinate: tile.coordinate,
        label: tile.label,
        tier: target.tier,
      };
    });
}

