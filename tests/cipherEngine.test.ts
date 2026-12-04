import { describe, expect, it } from 'vitest';
import {
  buildBoardTiles,
  candidateCells,
  coordinateFor,
  directionBetween,
  evaluateProbe,
  generateVaultForKey,
  hashString,
  manhattanDistance,
  mulberry32,
  solveVault,
  toPublicVault,
} from '@shared/cipherEngine';
import { PUZZLE_BANK, auditPuzzleBank } from '@shared/puzzleBank';
import { buildSignalCard } from '@shared/scorecard';
import { MAX_PROBES, TARGET_COUNT, TILE_COUNT, type Vault } from '@shared/types';

const VAULT_KEYS = ['2026-12-04', '2026-12-03', '2026-01-01', '2025-06-17', '2030-02-28'];

describe('puzzle bank', () => {
  it('has 30 curated boards with unique labels and cluster tags', () => {
    expect(PUZZLE_BANK).toHaveLength(30);
    expect(auditPuzzleBank()).toEqual([]);
  });

  it('builds a 5x5 grid where every cluster owns exactly five tiles', () => {
    for (const board of PUZZLE_BANK) {
      const tiles = buildBoardTiles(board);
      expect(tiles).toHaveLength(25);
      const counts = new Map<string, number>();
      for (const tile of tiles) counts.set(tile.cluster, (counts.get(tile.cluster) ?? 0) + 1);
      expect([...counts.values()]).toEqual([5, 5, 5, 5, 5]);
      expect(new Set(tiles.map((tile) => tile.label)).size).toBe(25);
      for (const tile of tiles) {
        expect(tile.label.length).toBeLessThanOrEqual(24);
        expect(tile.label.trim()).toBe(tile.label);
      }
    }
  });
});

describe('seeded PRNG', () => {
  it('is deterministic per seed and uniform-ish', () => {
    const a = mulberry32(42);
    const b = mulberry32(42);
    const first = Array.from({ length: 8 }, () => a());
    const second = Array.from({ length: 8 }, () => b());
    expect(first).toEqual(second);
    expect(new Set(first).size).toBe(8);
    for (const value of first) {
      expect(value).toBeGreaterThanOrEqual(0);
      expect(value).toBeLessThan(1);
    }
    expect(hashString('threadlock')).toBe(hashString('threadlock'));
    expect(hashString('threadlock')).not.toBe(hashString('threadloc'));
  });
});

describe('generateVaultForKey', () => {
  it('reproduces identical tiles and target indices for the same key', () => {
    for (const key of VAULT_KEYS) {
      const first = generateVaultForKey(key);
      const second = generateVaultForKey(key);
      expect(first.tiles).toEqual(second.tiles);
      expect(first.targets).toEqual(second.targets);
      expect(first.vaultId).toBe(second.vaultId);
      expect(JSON.stringify(first)).toBe(JSON.stringify(second));
    }
  });

  it('produces different vaults for different days', () => {
    const a = generateVaultForKey('2026-12-04');
    const b = generateVaultForKey('2026-12-05');
    expect(a.targets).not.toEqual(b.targets);
  });

  it('always picks four distinct spread targets with unique labels', () => {
    for (let day = 0; day < 120; day += 1) {
      const key = new Date(Date.UTC(2026, 0, 1) + day * 86_400_000).toISOString().slice(0, 10);
      const vault = generateVaultForKey(key);
      const indices = vault.targets.map((target) => target.index);
      expect(vault.tiles).toHaveLength(TILE_COUNT);
      expect(indices).toHaveLength(TARGET_COUNT);
      expect(new Set(indices).size).toBe(TARGET_COUNT);
      for (const index of indices) {
        expect(index).toBeGreaterThanOrEqual(0);
        expect(index).toBeLessThan(TILE_COUNT);
      }
      expect(new Set(vault.targets.map((target) => target.tier)).size).toBe(4);
      expect(new Set(vault.tiles.map((tile) => tile.label)).size).toBe(25);

      // Spatial spread: every corner quadrant occupied + meaningful pairwise distance.
      const quadrantOf = (index: number) => {
        const row = Math.floor(index / 5);
        const column = index % 5;
        const vertical = row <= 1 ? 0 : row >= 3 ? 2 : 1;
        const horizontal = column <= 1 ? 0 : column >= 3 ? 2 : 1;
        return vertical * 3 + horizontal;
      };
      const covered = new Set(indices.map(quadrantOf));
      expect([0, 2, 6, 8].every((quadrant) => covered.has(quadrant))).toBe(true);
      for (let i = 0; i < indices.length; i += 1) {
        for (let j = i + 1; j < indices.length; j += 1) {
          expect(manhattanDistance(indices[i]!, indices[j]!)).toBeGreaterThanOrEqual(3);
        }
      }
    }
  });

  it('is solvable inside the 3-5 probe design envelope for every day in a year', () => {
    for (let day = 0; day < 365; day += 1) {
      const key = new Date(Date.UTC(2026, 0, 1) + day * 86_400_000).toISOString().slice(0, 10);
      const vault = generateVaultForKey(key);
      const steps = solveVault(vault, MAX_PROBES);
      const locks = steps.filter((step) => step.evaluation.outcome === 'LOCKED');
      expect(locks).toHaveLength(TARGET_COUNT);
      expect(steps.length).toBeLessThanOrEqual(5);
      expect(new Set(steps.map((step) => step.tileIndex)).size).toBe(steps.length);
    }
  });
});

describe('geometry helpers', () => {
  it('maps indices to chess coordinates', () => {
    expect(coordinateFor(0)).toBe('A1');
    expect(coordinateFor(7)).toBe('B3');
    expect(coordinateFor(12)).toBe('C3');
    expect(coordinateFor(24)).toBe('E5');
  });

  it('computes Manhattan distance and 8-way vectors', () => {
    expect(manhattanDistance(0, 24)).toBe(8);
    expect(manhattanDistance(12, 12)).toBe(0);
    expect(directionBetween(0, 0).key).toBe('N'); // degenerate fallback
    expect(directionBetween(12, 2).key).toBe('N');
    expect(directionBetween(12, 8).key).toBe('NE');
    expect(directionBetween(12, 13).key).toBe('E');
    expect(directionBetween(12, 18).key).toBe('SE');
    expect(directionBetween(12, 22).key).toBe('S');
    expect(directionBetween(12, 16).key).toBe('SW');
    expect(directionBetween(12, 11).key).toBe('W');
    expect(directionBetween(12, 6).key).toBe('NW');
  });
});

describe('evaluateProbe', () => {
  const vault = generateVaultForKey('2026-12-04');

  it('reports LOCKED with the target tier and a bearing to the next live node', () => {
    for (const target of vault.targets) {
      const result = evaluateProbe(vault, target.index);
      expect(result.outcome).toBe('LOCKED');
      expect(result.tier).toBe(target.tier);
      const others = vault.targets.filter((other) => other.index !== target.index);
      if (others.length > 0) {
        const nearest = Math.min(...others.map((other) => manhattanDistance(target.index, other.index)));
        expect(result.distance).toBe(nearest);
        expect(result.direction).toMatch(/^(N|NE|E|SE|S|SW|W|NW)$/);
      }
    }
  });

  it('reports resonance with an exact vector and Manhattan distance to the nearest live node', () => {
    const locked: number[] = [];
    const probe = vault.targets.find((target) => !locked.includes(target.index))!;
    // Probe an adjacent, non-target tile and compare against the engine's answer.
    const neighbours = [probe.index - 1, probe.index + 1].filter(
      (index) =>
        index >= 0 && index < TILE_COUNT && !vault.targets.some((target) => target.index === index),
    );
    expect(neighbours.length).toBeGreaterThan(0);
    for (const index of neighbours) {
      const result = evaluateProbe(vault, index, locked);
      if (result.outcome === 'RESONANCE') {
        expect(result.direction).not.toBeNull();
        expect(result.vector?.symbol).toBeTruthy();
        expect(result.distance).toBe(manhattanDistance(index, probe.index));
        expect(result.resonance).toBeDefined();
      }
    }
  });

  it('handles the A1 corner, C3 centre and E5 corner deterministically', () => {
    for (const [index, coordinate] of [
      [0, 'A1'],
      [12, 'C3'],
      [24, 'E5'],
    ] as const) {
      const first = evaluateProbe(vault, index, []);
      const second = evaluateProbe(vault, index, []);
      expect(first).toEqual(second);
      expect(vault.tiles[index]?.coordinate).toBe(coordinate);
      if (first.outcome === 'RESONANCE') {
        expect(first.distance).toBeGreaterThanOrEqual(1);
        expect(first.distance).toBeLessThanOrEqual(8);
        expect(first.distance).toBe(
          Math.min(...vault.targets.map((target) => manhattanDistance(index, target.index))),
        );
        expect(first.direction).toMatch(/^(N|NE|E|SE|S|SW|W|NW)$/);
      }
      if (first.outcome === 'STATIC') {
        expect(first.distance).toBeNull();
        expect(first.direction).toBeNull();
      }
    }
  });

  it('keeps STATIC truly cold and RESONANCE within the documented thresholds', () => {
    let statics = 0;
    let resonances = 0;
    for (let index = 0; index < TILE_COUNT; index += 1) {
      if (vault.targets.some((target) => target.index === index)) continue;
      const result = evaluateProbe(vault, index, []);
      if (result.outcome === 'STATIC') {
        statics += 1;
        expect(result.distance).toBeNull();
        expect(result.direction).toBeNull();
        expect(result.resonance.row).toBe(false);
        expect(result.resonance.column).toBe(false);
      } else {
        resonances += 1;
        const isAxisHit = result.resonance.row || result.resonance.column;
        if (!isAxisHit) expect(result.distance).toBeLessThanOrEqual(2);
      }
    }
    expect(resonances + statics).toBe(TILE_COUNT - TARGET_COUNT);
    expect(statics).toBeGreaterThan(0);
    expect(resonances).toBeGreaterThan(statics);
  });

  it('reports STATIC cold reads at edge and centre coordinates with no live signal', () => {
    let staticHits = 0;
    for (let day = 0; day < 30; day += 1) {
      const key = new Date(Date.UTC(2026, 0, 1) + day * 86_400_000).toISOString().slice(0, 10);
      const dailyVault = generateVaultForKey(key);
      for (const index of [0, 12, 24]) {
        if (dailyVault.targets.some((target) => target.index === index)) continue;
        const result = evaluateProbe(dailyVault, index, []);
        if (result.outcome !== 'STATIC') continue;
        staticHits += 1;
        expect(result.distance).toBeNull();
        expect(result.direction).toBeNull();
        expect(result.vector).toBeNull();
        expect(result.tier).toBeNull();
        const row = Math.floor(index / 5);
        const column = index % 5;
        for (const target of dailyVault.targets) {
          const targetRow = Math.floor(target.index / 5);
          const targetColumn = target.index % 5;
          expect(targetRow).not.toBe(row);
          expect(targetColumn).not.toBe(column);
          expect(Math.abs(targetRow - row) + Math.abs(targetColumn - column)).toBeGreaterThan(2);
        }
      }
    }
    // A1/E5 sit on the seeded chain axis, so C3 is the reliable cold read.
    expect(staticHits).toBeGreaterThan(5);
  });

  it('ignores already locked targets when computing the nearest live node', () => {
    const [first, second] = vault.targets;
    const evaluation = evaluateProbe(vault, 12, [first!.index]);
    if (evaluation.outcome === 'RESONANCE') {
      expect(evaluation.distance).toBe(manhattanDistance(12, second!.index));
    }
    const allLocked = vault.targets.map((target) => target.index);
    const exhausted = evaluateProbe(vault, 12, allLocked);
    if (!allLocked.includes(12)) expect(exhausted.outcome).toBe('STATIC');
  });

  it('returns a safe STATIC result for out-of-range indices', () => {
    expect(evaluateProbe(vault, -1).outcome).toBe('STATIC');
    expect(evaluateProbe(vault, 25).outcome).toBe('STATIC');
  });
});

describe('candidate pruning', () => {
  it('never prunes a real remaining target', () => {
    const vault: Vault = generateVaultForKey('2026-12-04');
    const solverSteps = solveVault(vault, MAX_PROBES);
    const candidates = candidateCells(vault, solverSteps.map((step) => step.evaluation), []);
    for (const target of vault.targets) {
      if (solverSteps.some((step) => step.tileIndex === target.index)) continue;
      expect(candidates).toContain(target.index);
    }
  });
});

describe('anti-cheat serialisation', () => {
  it('strips every target index from the public vault', () => {
    const vault = generateVaultForKey('2026-12-04');
    const publicVault = toPublicVault(vault);
    const serialised = JSON.stringify(publicVault);
    expect(serialised).not.toContain('targets');
    expect(serialised).not.toContain('"tier"');
    for (const target of vault.targets) {
      expect(Object.keys(publicVault)).not.toContain('targets');
      expect(serialised.includes(`"index":${target.index}`)).toBe(true); // tiles are public…
    }
    // …but there is no field that says which tiles are targets.
    expect(Object.keys(publicVault).sort()).toEqual(
      [
        'boardId',
        'clusterTags',
        'maxProbes',
        'subtitle',
        'targetCount',
        'theme',
        'tiles',
        'title',
        'vaultId',
        'vaultKey',
      ].sort(),
    );
  });
});

describe('spoiler-free signal card', () => {
  const COORDINATES = /(^|[^A-Za-z0-9])([A-E][1-5])(?![0-9])/;

  it('never prints a target coordinate or a target word', () => {
    for (const key of VAULT_KEYS) {
      const vault = generateVaultForKey(key);
      const card = buildSignalCard({
        vaultId: vault.vaultId,
        status: 'WON',
        probesUsed: 4,
        maxProbes: MAX_PROBES,
        locks: TARGET_COUNT,
        targetCount: TARGET_COUNT,
        solveSeconds: 73,
        streak: 6,
        percentile: 88,
        subreddit: 'gamesonreddit',
      });
      expect(card).not.toMatch(COORDINATES);
      const upper = card.toUpperCase();
      for (const target of vault.targets) {
        const word = vault.tiles[target.index]!.label.toUpperCase();
        expect(upper).not.toContain(word);
        expect(upper).not.toContain(vault.tiles[target.index]!.coordinate);
      }
      expect(card).toContain(vault.vaultId);
      expect(card).toContain('4/6');
      expect(card).toContain('1:13');
      expect(card).toContain('BEATS 88%');
      expect(card).toContain('🔥 6 DAYS');
    }
  });

  it('renders loss and in-progress states without leaks', () => {
    const lost = buildSignalCard({
      vaultId: 'TL-0001-OM',
      status: 'LOST',
      probesUsed: 6,
      maxProbes: 6,
      locks: 2,
      targetCount: 4,
      solveSeconds: 240,
      streak: 0,
      percentile: 3,
      subreddit: 'threadlock_dev',
    });
    expect(lost).toContain('VAULT SEALED');
    expect(lost).toContain('NO CHAIN YET');
    expect(lost).not.toMatch(COORDINATES);

    const active = buildSignalCard({
      vaultId: 'TL-0001-OM',
      status: 'ACTIVE',
      probesUsed: 2,
      maxProbes: 6,
      locks: 1,
      targetCount: 4,
      solveSeconds: 12,
      streak: 3,
      percentile: 50,
      subreddit: 'threadlock_dev',
    });
    expect(active).toContain('SIGNAL IN PROGRESS');
    expect(active).not.toMatch(COORDINATES);
  });
});
