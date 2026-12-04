/**
 * THREADLOCK game service.
 *
 * Pure-ish orchestration: every external effect goes through `KeyValueStore` or
 * `RedditGateway`, so the whole game can be driven by HTTP tests with an
 * in-memory store and a local Reddit gateway.
 */

import {
  MAX_PROBES,
  TARGET_COUNT,
  TILE_COUNT,
  TIER_META,
  flairForStreak,
  FLAIR_TIERS,
  type ApiError,
  type DemoScenario,
  type DemoScenarioResponse,
  type GameStatus,
  type HeatmapStats,
  type InitResponse,
  type LockTier,
  type LeaderboardEntry,
  type ProbeResponse,
  type RecordedProbe,
  type ShareCommentResponse,
  type SolutionReveal,
  type UserProfile,
  type UserProfileView,
  type Vault,
  type VaultOption,
  type VaultSession,
  type SessionView,
  type PublicVault,
} from '@shared/types';
import {
  addDaysToKey,
  coordinateFor,
  dayKeyOf,
  dayKeyToEpochDay,
  evaluateProbe,
  generateVaultForKey,
  hashString,
  isVaultKeyFormat,
  mulberry32,
  solutionTiles,
  toPublicVault,
} from '@shared/cipherEngine';
import { buildSignalCard } from '@shared/scorecard';
import type { KeyValueStore } from './redisStore';
import {
  defaultSnoovatarFor,
  type RedditGateway,
  type ViewerIdentity,
} from './redditService';

const VAULT_WINDOW_DAYS = 30;
const HEATMAP_TTL_SECONDS = 60 * 60 * 24 * 45;
const ARCHIVE_OPTIONS = 2;

export type ApiErrorCode = ApiError['code'];

export class ThreadlockError extends Error {
  readonly code: ApiErrorCode;
  readonly status: number;

  constructor(code: ApiErrorCode, message: string, status = 400) {
    super(message);
    this.name = 'ThreadlockError';
    this.code = code;
    this.status = status;
  }
}

/* -------------------------------------------------------------------------- */
/* Redis keys (documented in README)                                           */
/* -------------------------------------------------------------------------- */

export const KEYS = {
  heatmap: (vaultKey: string) => `tl:day:${vaultKey}:heatmap`,
  userDay: (userId: string, vaultKey: string) => `tl:user:${userId}:day:${vaultKey}`,
  profile: (userId: string) => `tl:user:${userId}:profile`,
  leaderboard: 'tl:leaderboard:streaks',
} as const;

export interface ServiceDeps {
  readonly store: KeyValueStore;
  readonly gateway: RedditGateway;
  readonly now?: () => number;
}

function toNumber(value: string | undefined): number {
  const parsed = Number(value ?? 0);
  return Number.isFinite(parsed) ? parsed : 0;
}

function round1(value: number): number {
  return Math.round(value * 10) / 10;
}

function clampPercentile(value: number): number {
  return Math.max(1, Math.min(100, Math.round(value)));
}

/* -------------------------------------------------------------------------- */
/* Sessions & profiles                                                         */
/* -------------------------------------------------------------------------- */

function emptySession(identity: ViewerIdentity, vaultKey: string, now: number): VaultSession {
  return {
    vaultKey,
    userId: identity.userId,
    username: identity.username,
    probes: [],
    status: 'ACTIVE',
    startedAt: now,
    finishedAt: null,
  };
}

function parseSession(raw: string | null): VaultSession | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Partial<VaultSession>;
    if (!parsed || typeof parsed.vaultKey !== 'string' || !Array.isArray(parsed.probes)) return null;
    return {
      vaultKey: parsed.vaultKey,
      userId: parsed.userId ?? '',
      username: parsed.username ?? '',
      probes: parsed.probes,
      status: parsed.status ?? 'ACTIVE',
      startedAt: parsed.startedAt ?? 0,
      finishedAt: parsed.finishedAt ?? null,
    };
  } catch {
    return null;
  }
}

export function sessionView(session: VaultSession, maxProbes = MAX_PROBES): SessionView {
  const locks = session.probes.filter((probe) => probe.outcome === 'LOCKED');
  const lockedTiers = locks
    .map((probe) => probe.tier)
    .filter((tier): tier is LockTier => tier !== null)
    .sort((a, b) => TIER_META[a].order - TIER_META[b].order);
  return {
    vaultKey: session.vaultKey,
    probes: session.probes,
    status: session.status,
    remainingProbes: Math.max(0, maxProbes - session.probes.length),
    lockedTiers,
    remainingTargets: Math.max(0, TARGET_COUNT - locks.length),
    startedAt: session.startedAt,
    finishedAt: session.finishedAt,
    solvedInSeconds:
      session.finishedAt === null
        ? null
        : Math.max(0, Math.round((session.finishedAt - session.startedAt) / 1000)),
  };
}

function profileView(profile: UserProfile, isLocal: boolean, subreddit: string): UserProfileView {
  const flair = flairForStreak(profile.currentStreak);
  const nextFlair = FLAIR_TIERS.find((tier) => tier.minStreak > profile.currentStreak) ?? null;
  return {
    userId: profile.userId,
    username: profile.username,
    currentStreak: profile.currentStreak,
    bestStreak: profile.bestStreak,
    totalWins: profile.totalWins,
    totalPlays: profile.totalPlays,
    flair,
    snoovatarUrl: profile.snoovatarUrl ?? defaultSnoovatarFor(profile.username),
    nextFlair,
    nextFlairIn: nextFlair ? nextFlair.minStreak - profile.currentStreak : null,
    isLocalPreview: isLocal,
    subreddit,
  };
}

/* -------------------------------------------------------------------------- */
/* Heatmap                                                                     */
/* -------------------------------------------------------------------------- */

function buildHeatmap(vaultKey: string, raw: Record<string, string>): HeatmapStats {
  const totalProbes = toNumber(raw.probes);
  const sessions = toNumber(raw.sessions);
  const sumProbes = toNumber(raw.sumProbes);
  let hottestIndex: number | null = null;
  let hottestCount = 0;
  const tiles = Array.from({ length: TILE_COUNT }, (_, index) => {
    const count = toNumber(raw[`t${index}`]);
    if (count > hottestCount) {
      hottestCount = count;
      hottestIndex = index;
    }
    return {
      index,
      count,
      percent: totalProbes > 0 ? round1((count / totalProbes) * 100) : 0,
    };
  });
  return {
    vaultKey,
    totalProbes,
    sessions,
    tiles,
    hottestIndex: hottestCount > 0 ? hottestIndex : null,
    averageProbes: sessions > 0 ? round1(sumProbes / sessions) : 0,
  };
}

function percentileFor(raw: Record<string, string>, status: GameStatus, used: number): number {
  if (status === 'ACTIVE') return 50;
  if (status === 'LOST') {
    return clampPercentile(((MAX_PROBES - used) / MAX_PROBES) * 100);
  }
  const sessions = toNumber(raw.sessions);
  if (sessions <= 0) return 50;
  let better = 0;
  for (let probes = 1; probes < used; probes += 1) better += toNumber(raw[`h${probes}`]);
  return clampPercentile(((sessions - better) / sessions) * 100);
}

/* -------------------------------------------------------------------------- */
/* Service                                                                     */
/* -------------------------------------------------------------------------- */

export class ThreadlockService {
  private readonly store: KeyValueStore;
  private readonly gateway: RedditGateway;
  private readonly clock: () => number;

  constructor(deps: ServiceDeps) {
    this.store = deps.store;
    this.gateway = deps.gateway;
    this.clock = deps.now ?? (() => Date.now());
  }

  /* ----------------------------- helpers --------------------------------- */

  private resolveVaultKey(requested: string | null | undefined): string {
    const now = this.clock();
    const todayKey = dayKeyOf(new Date(now));
    if (!requested) return todayKey;
    if (!isVaultKeyFormat(requested)) {
      throw new ThreadlockError('INVALID_VAULT', 'Vault key must look like YYYY-MM-DD.', 400);
    }
    const requestedDay = dayKeyToEpochDay(requested);
    const todayDay = dayKeyToEpochDay(todayKey);
    if (requestedDay === null || todayDay === null) {
      throw new ThreadlockError('INVALID_VAULT', 'Vault key is not a real date.', 400);
    }
    if (requestedDay > todayDay) {
      throw new ThreadlockError('INVALID_VAULT', 'Future vaults are sealed. Nice try.', 403);
    }
    if (requestedDay < todayDay - (VAULT_WINDOW_DAYS - 1)) {
      throw new ThreadlockError('INVALID_VAULT', 'This vault has rotated out of the archive.', 403);
    }
    return requested;
  }

  private async loadProfile(identity: ViewerIdentity): Promise<UserProfile> {
    const raw = await this.store.getString(KEYS.profile(identity.userId));
    const now = this.clock();
    if (raw) {
      try {
        const parsed = JSON.parse(raw) as UserProfile;
        const currentStreak = Number(parsed.currentStreak ?? 0);
        return {
          ...parsed,
          userId: identity.userId,
          username: identity.username,
          snoovatarUrl: identity.snoovatarUrl ?? parsed.snoovatarUrl ?? null,
          currentStreak,
          bestStreak: Math.max(Number(parsed.bestStreak ?? 0), currentStreak),
          flairTier: flairForStreak(currentStreak).key,
          updatedAt: now,
        };
      } catch {
        // fall through to a fresh profile
      }
    }
    return {
      userId: identity.userId,
      username: identity.username,
      currentStreak: 0,
      bestStreak: 0,
      lastWinDay: null,
      totalWins: 0,
      totalPlays: 0,
      flairTier: 'INITIATE',
      snoovatarUrl: identity.snoovatarUrl,
      updatedAt: now,
    };
  }

  private async saveProfile(profile: UserProfile): Promise<void> {
    await this.store.setString(KEYS.profile(profile.userId), JSON.stringify(profile));
  }

  private async loadSession(
    identity: ViewerIdentity,
    vaultKey: string,
    createIfMissing: boolean,
  ): Promise<VaultSession | null> {
    const raw = await this.store.getString(KEYS.userDay(identity.userId, vaultKey));
    const parsed = parseSession(raw);
    if (parsed) return parsed;
    if (!createIfMissing) return null;
    const session = emptySession(identity, vaultKey, this.clock());
    await this.store.setString(KEYS.userDay(identity.userId, vaultKey), JSON.stringify(session));
    return session;
  }

  private async saveSession(session: VaultSession): Promise<void> {
    await this.store.setString(KEYS.userDay(session.userId, session.vaultKey), JSON.stringify(session));
  }

  private async readLeaderboard(limit = 5): Promise<LeaderboardEntry[]> {
    const raw = await this.store.hGetAll(KEYS.leaderboard);
    const entries = Object.entries(raw)
      .map(([userId, payload]) => {
        try {
          const parsed = JSON.parse(payload) as {
            username?: string;
            streak?: number;
            bestStreak?: number;
            flairTier?: string;
            snoovatarUrl?: string;
          };
          return {
            userId,
            username: parsed.username ?? 'redditor',
            streak: Number(parsed.streak ?? 0),
            bestStreak: Number(parsed.bestStreak ?? 0),
            flair: flairForStreak(Number(parsed.streak ?? 0)),
            snoovatarUrl: parsed.snoovatarUrl ?? defaultSnoovatarFor(userId),
          };
        } catch {
          return null;
        }
      })
      .filter((entry): entry is Omit<LeaderboardEntry, 'rank'> => entry !== null)
      .sort((a, b) => b.streak - a.streak || b.bestStreak - a.bestStreak || a.username.localeCompare(b.username))
      .slice(0, limit);

    return entries.map((entry, index) => ({ ...entry, rank: index + 1 }));
  }

  private async writeLeaderboardEntry(profile: UserProfile): Promise<void> {
    await this.store.hSet(KEYS.leaderboard, {
      [profile.userId]: JSON.stringify({
        username: profile.username,
        streak: profile.currentStreak,
        bestStreak: profile.bestStreak,
        flairTier: profile.flairTier,
        snoovatarUrl: profile.snoovatarUrl ?? defaultSnoovatarFor(profile.username),
      }),
    });
  }

  private async vaultOptions(identity: ViewerIdentity, todayKey: string): Promise<VaultOption[]> {
    const options: VaultOption[] = [];
    for (let offset = 0; offset <= ARCHIVE_OPTIONS; offset += 1) {
      const vaultKey = addDaysToKey(todayKey, -offset);
      const session = await this.loadSession(identity, vaultKey, false);
      options.push({
        vaultKey,
        label: offset === 0 ? 'Today' : `Archive #${String(offset).padStart(2, '0')}`,
        dayLabel:
          offset === 0
            ? 'Live vault'
            : new Date(`${vaultKey}T00:00:00.000Z`).toLocaleDateString('en-US', {
                month: 'short',
                day: 'numeric',
                timeZone: 'UTC',
              }),
        isToday: offset === 0,
        status: session?.status ?? 'ACTIVE',
      });
    }
    return options;
  }

  private publicVaultFor(vault: Vault): PublicVault {
    return toPublicVault(vault);
  }

  private solutionFor(vault: Vault, session: VaultSession, status: 'WON' | 'LOST'): SolutionReveal {
    return {
      vaultKey: vault.vaultKey,
      vaultId: vault.vaultId,
      status,
      targets: solutionTiles(vault),
      probeCount: session.probes.length,
      solvedInSeconds:
        session.finishedAt === null
          ? 0
          : Math.max(0, Math.round((session.finishedAt - session.startedAt) / 1000)),
    };
  }

  /* ------------------------------- init ---------------------------------- */

  async init(input: { vaultKey?: string | null } = {}): Promise<InitResponse> {
    const identity = await this.gateway.identity();
    const vaultKey = this.resolveVaultKey(input.vaultKey);
    const vault = generateVaultForKey(vaultKey);
    const todayKey = dayKeyOf(new Date(this.clock()));

    const [profile, session] = await Promise.all([
      this.loadProfile(identity),
      this.loadSession(identity, vaultKey, true),
    ]);
    const rawHeat = await this.store.hGetAll(KEYS.heatmap(vaultKey));
    const heatmap = buildHeatmap(vaultKey, rawHeat);
    const [leaderboard, vaults] = await Promise.all([
      this.readLeaderboard(),
      this.vaultOptions(identity, todayKey),
    ]);
    await this.saveProfile(profile);

    const activeSession = session ?? emptySession(identity, vaultKey, this.clock());
    return {
      mode: identity.isLocal ? 'local' : 'reddit',
      serverTime: this.clock(),
      todayKey,
      subreddit: identity.subredditName,
      vault: this.publicVaultFor(vault),
      session: sessionView(activeSession),
      profile: profileView(profile, identity.isLocal, identity.subredditName),
      heatmap,
      leaderboard,
      vaults,
      config: {
        maxProbes: MAX_PROBES,
        targetCount: TARGET_COUNT,
        gridSize: 5,
        probeTiers: ['CORE', 'BRIDGE', 'ECHO', 'KEYSTONE'],
      },
      percentile: percentileFor(rawHeat, activeSession.status, activeSession.probes.length),
    };
  }

  /* ------------------------------- probe --------------------------------- */

  async probe(input: { vaultKey?: string | null; tileIndex: number }): Promise<ProbeResponse> {
    const identity = await this.gateway.identity();
    const vaultKey = this.resolveVaultKey(input.vaultKey);
    const tileIndex = input.tileIndex;

    if (!Number.isInteger(tileIndex) || tileIndex < 0 || tileIndex >= TILE_COUNT) {
      throw new ThreadlockError('INVALID_TILE', 'Probe index must be an integer from 0 to 24.', 400);
    }

    const vault = generateVaultForKey(vaultKey);
    const session = await this.loadSession(identity, vaultKey, true);
    if (!session) throw new ThreadlockError('INTERNAL', 'Session unavailable.', 500);

    if (session.status !== 'ACTIVE') {
      throw new ThreadlockError(
        'ROUND_COMPLETE',
        'This vault round is closed. Use "Reset vault" to replay it.',
        409,
      );
    }
    if (session.probes.some((probe) => probe.tileIndex === tileIndex)) {
      throw new ThreadlockError(
        'DUPLICATE_PROBE',
        `Tile ${coordinateFor(tileIndex)} was already probed. Pick an untouched tile.`,
        400,
      );
    }

    const now = this.clock();
    const lockedIndices = session.probes
      .filter((probe) => probe.outcome === 'LOCKED')
      .map((probe) => probe.tileIndex);
    const evaluation = evaluateProbe(vault, tileIndex, lockedIndices);
    const recorded: RecordedProbe = {
      tileIndex,
      outcome: evaluation.outcome,
      direction: evaluation.direction,
      distance: evaluation.distance,
      tier: evaluation.tier,
      at: now,
    };

    const probes = [...session.probes, recorded];
    const locks = probes.filter((probe) => probe.outcome === 'LOCKED').length;
    const status: GameStatus =
      locks >= TARGET_COUNT ? 'WON' : probes.length >= MAX_PROBES ? 'LOST' : 'ACTIVE';
    const updatedSession: VaultSession = {
      ...session,
      username: identity.username,
      probes,
      status,
      finishedAt: status === 'ACTIVE' ? null : now,
    };

    // Telemetry first: the community heatmap counts every probe, finished or not.
    const heatKey = KEYS.heatmap(vaultKey);
    await this.store.hIncrBy(heatKey, `t${tileIndex}`, 1);
    await this.store.hIncrBy(heatKey, 'probes', 1);
    if (status !== 'ACTIVE') {
      await this.store.hIncrBy(heatKey, 'sessions', 1);
      await this.store.hIncrBy(heatKey, 'sumProbes', probes.length);
      await this.store.hIncrBy(heatKey, `h${probes.length}`, 1);
    }
    // Rolling TTL keeps a subreddit's telemetry storage bounded.
    await this.store.expire(heatKey, HEATMAP_TTL_SECONDS);

    let profile = await this.loadProfile(identity);
    let flairUpgraded = null as ProbeResponse['flairUpgraded'];
    const todayKey = dayKeyOf(new Date(now));
    const isDaily = vaultKey === todayKey;

    if (status !== 'ACTIVE') {
      profile = { ...profile, totalPlays: profile.totalPlays + 1 };

      if (status === 'WON') {
        profile = { ...profile, totalWins: profile.totalWins + 1 };
        if (isDaily && profile.lastWinDay !== todayKey) {
          const yesterday = addDaysToKey(todayKey, -1);
          const nextStreak = profile.lastWinDay === yesterday ? profile.currentStreak + 1 : 1;
          profile = {
            ...profile,
            currentStreak: nextStreak,
            bestStreak: Math.max(profile.bestStreak, nextStreak),
            lastWinDay: todayKey,
          };
        }
        const tier = flairForStreak(profile.currentStreak);
        if (tier.key !== profile.flairTier) {
          profile = { ...profile, flairTier: tier.key };
          const outcome = await this.gateway.setUserFlair(identity, tier);
          flairUpgraded = outcome.applied ? tier : null;
        }
        if (isDaily) await this.writeLeaderboardEntry(profile);
      } else if (isDaily && profile.lastWinDay !== todayKey) {
        profile = { ...profile, currentStreak: 0, flairTier: 'INITIATE' };
      }

      profile = { ...profile, updatedAt: now };
      await this.saveProfile(profile);
      await this.saveSession(updatedSession);
    } else {
      await this.saveSession(updatedSession);
    }

    const rawHeat = await this.store.hGetAll(heatKey);
    const heatmap = buildHeatmap(vaultKey, rawHeat);
    const leaderboard = await this.readLeaderboard();
    const percentile = percentileFor(rawHeat, status, probes.length);
    const solution = status === 'ACTIVE' ? null : this.solutionFor(vault, updatedSession, status);

    return {
      probe: recorded,
      session: sessionView(updatedSession),
      profile: profileView(profile, identity.isLocal, identity.subredditName),
      heatmap,
      leaderboard,
      solution,
      message: this.tacticalMessage(vault, recorded, evaluation, probes.length, locks, status),
      flairUpgraded,
      percentile,
    };
  }

  private tacticalMessage(
    vault: Vault,
    probe: RecordedProbe,
    evaluation: ReturnType<typeof evaluateProbe>,
    used: number,
    lockedCount: number,
    status: GameStatus,
  ): string {
    const targetCount = vault.targets.length;
    const remainingCount = Math.max(0, targetCount - lockedCount);

    if (status === 'WON') {
      return `Vault breached in ${used}/${MAX_PROBES} probes — all ${targetCount} nodes secured. Signal card unlocked.`;
    }
    if (status === 'LOST') {
      return `Vault sealed with ${remainingCount} node${remainingCount === 1 ? '' : 's'} still live. Reset the vault to run it again.`;
    }

    const tile = vault.tiles[probe.tileIndex];
    const remainingProbes = Math.max(0, MAX_PROBES - used);
    const pressure =
      remainingProbes <= 2
        ? ` ${remainingProbes} probe${remainingProbes === 1 ? '' : 's'} left — commit to a line.`
        : '';

    if (probe.outcome === 'LOCKED') {
      const meta = probe.tier ? TIER_META[probe.tier] : null;
      return `${meta?.badge ?? 'TARGET'} locked at ${tile?.coordinate ?? 'that tile'} — ${remainingCount} node${remainingCount === 1 ? '' : 's'} remaining.${pressure}`;
    }

    if (probe.outcome === 'RESONANCE') {
      const notes: string[] = [];
      if (evaluation.resonance.row) notes.push('row');
      if (evaluation.resonance.column) notes.push('column');
      if (evaluation.resonance.cluster && evaluation.resonance.clusterTag) {
        notes.push(`cluster “${evaluation.resonance.clusterTag}”`);
      }
      const axes = notes.length > 0 ? ` Aligned on ${notes.join(' + ')}.` : '';
      const symbol = evaluation.vector?.symbol ?? '↑';
      return `Resonance ${symbol} ${evaluation.vector?.label ?? ''} · Δ${evaluation.distance} from ${tile?.coordinate ?? 'tile'}.${axes}${pressure}`;
    }

    return `Static on ${tile?.coordinate ?? 'that tile'} — no live node on its row or column, and nothing within 2 tiles. Re-anchor.${pressure}`;
  }

  /* --------------------------- share comment ------------------------------ */

  async shareComment(input: { vaultKey?: string | null }): Promise<ShareCommentResponse> {
    const identity = await this.gateway.identity();
    const vaultKey = this.resolveVaultKey(input.vaultKey);
    const vault = generateVaultForKey(vaultKey);
    const session = await this.loadSession(identity, vaultKey, false);
    if (!session) {
      throw new ThreadlockError('NOT_READY', 'Nothing to share yet — open the vault first.', 400);
    }
    if (session.status === 'ACTIVE') {
      throw new ThreadlockError('NOT_READY', 'Finish the vault before posting a signal card.', 400);
    }

    const profile = await this.loadProfile(identity);
    const rawHeat = await this.store.hGetAll(KEYS.heatmap(vaultKey));
    const percentile = percentileFor(rawHeat, session.status, session.probes.length);
    const locks = session.probes.filter((probe) => probe.outcome === 'LOCKED').length;
    const solveSeconds =
      session.finishedAt === null ? 0 : (session.finishedAt - session.startedAt) / 1000;

    const text = buildSignalCard({
      vaultId: vault.vaultId,
      status: session.status === 'WON' ? 'WON' : 'LOST',
      probesUsed: session.probes.length,
      maxProbes: MAX_PROBES,
      locks,
      targetCount: TARGET_COUNT,
      solveSeconds,
      streak: profile.currentStreak,
      percentile,
      subreddit: identity.subredditName,
    });

    const outcome = await this.gateway.submitComment(identity, text);
    return {
      text,
      posted: outcome.posted,
      commentId: outcome.commentId,
      permalink: outcome.permalink,
      notice: outcome.reason,
    };
  }

  /* ------------------------------- demo ---------------------------------- */

  async demo(input: { scenario: DemoScenario; vaultKey?: string | null }): Promise<DemoScenarioResponse> {
    const vaultKey = this.resolveVaultKey(input.vaultKey);
    const vault = generateVaultForKey(vaultKey);
    const identity = await this.gateway.identity();

    switch (input.scenario) {
      case 'seed_community': {
        await this.seedCommunity(vault);
        const state = await this.init({ vaultKey });
        return {
          scenario: input.scenario,
          message: 'Community telemetry seeded: 25 live tile percentages and a 5-player streak board.',
          sequence: [],
          state,
          flairUpgraded: null,
          solution: null,
        };
      }
      case 'reset_session': {
        await this.store.del(KEYS.userDay(identity.userId, vaultKey));
        const state = await this.init({ vaultKey });
        return {
          scenario: input.scenario,
          message: 'Session cleared. Fresh 6 probes loaded for this vault.',
          sequence: [],
          state,
          flairUpgraded: null,
          solution: null,
        };
      }
      case 'prime_streak': {
        // Demo/recording helper: put the viewer on a two-day streak with yesterday
        // counted, so winning today's vault actually crosses the three-day
        // Signal Runner flair threshold and the upgrade can be shown on camera.
        const todayKey = dayKeyOf(new Date(this.clock()));
        const profile = await this.loadProfile(identity);
        await this.saveProfile({
          ...profile,
          currentStreak: 2,
          bestStreak: Math.max(profile.bestStreak, 2),
          lastWinDay: addDaysToKey(todayKey, -1),
          flairTier: flairForStreak(2).key,
          updatedAt: this.clock(),
        });
        await this.store.del(KEYS.userDay(identity.userId, vaultKey));
        const primed = await this.init({ vaultKey });
        return {
          scenario: input.scenario,
          message: 'Streak primed at 2 days: today’s win unlocks ⚡ Signal Runner flair.',
          sequence: [],
          state: primed,
          flairUpgraded: null,
          solution: null,
        };
      }
      case 'auto_solve_demo': {
        await this.store.del(KEYS.userDay(identity.userId, vaultKey));
        const todayKey = dayKeyOf(new Date(this.clock()));
        // Prime a short streak (never downgrade one) so the demo actually shows the
        // flair upgrade instead of a streak of 1 that keeps the same tier.
        const existing = await this.loadProfile(identity);
        if (existing.currentStreak < 2) {
          await this.saveProfile({
            ...existing,
            currentStreak: 2,
            bestStreak: Math.max(existing.bestStreak, 2),
            lastWinDay: addDaysToKey(todayKey, -1),
            flairTier: flairForStreak(2).key,
            updatedAt: this.clock(),
          });
        }
        let flairUpgraded: ProbeResponse['flairUpgraded'] = null;
        const solvingOrder = [...vault.targets].sort(
          (a, b) => TIER_META[a.tier].order - TIER_META[b.tier].order,
        );
        let last: ProbeResponse | null = null;
        for (const target of solvingOrder) {
          last = await this.probe({ vaultKey, tileIndex: target.index });
          if (last.flairUpgraded) flairUpgraded = last.flairUpgraded;
        }
        const sequence = last?.session.probes ?? [];
        const finalState = await this.init({ vaultKey });
        const finalSession = await this.loadSession(identity, vaultKey, false);
        return {
          scenario: input.scenario,
          message: `Auto-solve complete: 4/4 nodes locked in ${sequence.length}/6 probes.`,
          sequence,
          state: finalState,
          flairUpgraded,
          solution: finalSession ? this.solutionFor(vault, finalSession, 'WON') : null,
        };
      }
      default: {
        throw new ThreadlockError('BAD_REQUEST', 'Unknown demo scenario.', 400);
      }
    }
  }

  private async seedCommunity(vault: Vault): Promise<void> {
    const rng = mulberry32(hashString(`threadlock:community:${vault.vaultKey}`));
    const totalProbes = 1480 + Math.floor(rng() * 900);
    const weights = Array.from({ length: TILE_COUNT }, (_, index) => {
      const hotBias = index === 12 ? 1.15 : index % 7 === 0 ? 0.45 : 0;
      return 0.35 + rng() * 0.9 + hotBias;
    });
    const weightSum = weights.reduce((sum, weight) => sum + weight, 0);
    const fields: Record<string, string | number> = {};
    let assigned = 0;
    weights.forEach((weight, index) => {
      const count = Math.max(1, Math.round((weight / weightSum) * totalProbes));
      assigned += count;
      fields[`t${index}`] = count;
    });
    const sessions = 236 + Math.floor(rng() * 90);
    fields.probes = assigned;
    fields.sessions = sessions;
    fields.sumProbes = Math.round(sessions * 4.4);
    const histograms: [number, number][] = [
      [3, Math.round(sessions * 0.14)],
      [4, Math.round(sessions * 0.31)],
      [5, Math.round(sessions * 0.28)],
      [6, Math.round(sessions * 0.27)],
    ];
    for (const [probes, count] of histograms) fields[`h${probes}`] = count;
    await this.store.hSet(KEYS.heatmap(vault.vaultKey), fields);
    await this.store.expire(KEYS.heatmap(vault.vaultKey), HEATMAP_TTL_SECONDS);

    const players: { username: string; streak: number; best: number }[] = [
      { username: 'cipherfox', streak: 21, best: 24 },
      { username: 'vaultrunner', streak: 14, best: 17 },
      { username: 'obsidian_kate', streak: 9, best: 12 },
      { username: 'delta_signal', streak: 6, best: 8 },
      { username: 'resonance_rae', streak: 4, best: 6 },
    ];
    for (const player of players) {
      await this.store.hSet(KEYS.leaderboard, {
        [`seed:${player.username}`]: JSON.stringify({
          username: player.username,
          streak: player.streak,
          bestStreak: player.best,
          flairTier: flairForStreak(player.streak).key,
          snoovatarUrl: defaultSnoovatarFor(player.username),
        }),
      });
    }
  }

  /* ------------------------------- posts ---------------------------------- */

  async createPost(): Promise<{
    status: 'success' | 'error';
    message: string;
    postId: string | null;
    subredditName: string;
  }> {
    const identity = await this.gateway.identity();
    const vaultKey = dayKeyOf(new Date(this.clock()));
    const vault = generateVaultForKey(vaultKey);
    const outcome = await this.gateway.createVaultPost(
      identity,
      `THREADLOCK · ${vault.vaultId} · ${vault.title}`,
    );
    return {
      status: outcome.posted && outcome.postId ? 'success' : 'error',
      message: outcome.posted
        ? outcome.reason
        : outcome.reason || 'Reddit rejected the post request.',
      postId: outcome.postId,
      subredditName: identity.subredditName,
    };
  }
}
