import { afterEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import { generateVaultForKey } from '@shared/cipherEngine';
import { MAX_PROBES, TARGET_COUNT } from '@shared/types';
import { createApiApp } from '../server/app';
import { KEYS } from '../server/gameService';
import { MemoryStore } from '../server/redisStore';
import type { RedditGateway } from '../server/redditService';
import { createHarness, FIXED_NOW, TODAY_KEY, YESTERDAY_KEY, type Harness } from './helpers/harness';

const harnesses: Harness[] = [];

function boot(): Harness {
  const harness = createHarness();
  harnesses.push(harness);
  return harness;
}

function vaultForToday() {
  return generateVaultForKey(TODAY_KEY);
}

function missIndices(count: number): number[] {
  const vault = vaultForToday();
  const targets = new Set(vault.targets.map((target) => target.index));
  return vault.tiles
    .map((tile) => tile.index)
    .filter((index) => !targets.has(index))
    .slice(0, count);
}

afterEach(async () => {
  await Promise.all(harnesses.splice(0).map((harness) => harness.close()));
});

describe('GET /api/init', () => {
  it('returns the sanitized vault without leaking target indices', async () => {
    const harness = boot();
    const response = await request(harness.server).get('/api/init').expect(200);
    const body = response.body;

    expect(body.mode).toBe('local');
    expect(body.vault.tiles).toHaveLength(25);
    expect(body.vault).not.toHaveProperty('targets');
    expect(body.vault).not.toHaveProperty('solution');
    expect(body).not.toHaveProperty('solution');
    expect(JSON.stringify(body)).not.toContain('"targets"');

    for (const tile of body.vault.tiles) {
      expect(Object.keys(tile).sort()).toEqual([
        'cluster',
        'column',
        'coordinate',
        'index',
        'label',
        'row',
      ]);
    }

    expect(body.session.status).toBe('ACTIVE');
    expect(body.session.probes).toEqual([]);
    expect(body.session.remainingProbes).toBe(MAX_PROBES);
    expect(body.heatmap.tiles).toHaveLength(25);
    expect(body.heatmap.totalProbes).toBe(0);
    expect(body.vaults).toHaveLength(3);
    expect(body.vaults[0].isToday).toBe(true);
    expect(body.config.maxProbes).toBe(MAX_PROBES);
    expect(body.config.targetCount).toBe(TARGET_COUNT);
    expect(body.profile.username).toBe('vault_hunter');
    expect(body.profile.flair.key).toBe('INITIATE');
    expect(body.subreddit).toBe('threadlock_dev');
    expect(body.serverTime).toBeTypeOf('number');
  });

  it('returns the engine targets for a finished vault only', async () => {
    const harness = boot();
    const targets = vaultForToday().targets.map((target) => target.index);
    let last: request.Response | null = null;
    for (const index of targets) {
      last = await request(harness.server)
        .post('/api/probe')
        .send({ vaultKey: TODAY_KEY, tileIndex: index })
        .expect(200);
    }
    expect(last?.body.solution).not.toBeNull();
    const solutionIndices = last!.body.solution.targets.map((t: { index: number }) => t.index);
    expect(new Set(solutionIndices)).toEqual(new Set(targets));

    const init = await request(harness.server).get(`/api/init?vaultKey=${TODAY_KEY}`).expect(200);
    expect(init.body.session.status).toBe('WON');
    expect(JSON.stringify(init.body)).not.toContain('"targets"');
  });

  it('accepts archives inside the rolling window and rejects invalid/future vaults', async () => {
    const harness = boot();
    const archive = await request(harness.server).get(`/api/init?vaultKey=${YESTERDAY_KEY}`).expect(200);
    expect(archive.body.vault.vaultKey).toBe(YESTERDAY_KEY);
    expect(archive.body.vaults[1].label).toBe('Archive #01');

    await request(harness.server).get('/api/init?vaultKey=2026-12-05').expect(403);
    await request(harness.server).get('/api/init?vaultKey=not-a-date').expect(400);
    await request(harness.server).get('/api/init?vaultKey=1999-01-01').expect(403);
  });
});

describe('POST /api/probe — win flow', () => {
  it('locks all four nodes, extends the streak, upgrades flair, writes Redis and reveals the solution', async () => {
    const harness = boot();
    await harness.seedProfile({
      currentStreak: 2,
      bestStreak: 4,
      lastWinDay: YESTERDAY_KEY,
      totalWins: 2,
      totalPlays: 3,
      flairTier: 'INITIATE',
    });

    const targets = vaultForToday().targets.map((target) => target.index);
    const responses: request.Response[] = [];
    for (const index of targets) {
      responses.push(
        await request(harness.server)
          .post('/api/probe')
          .send({ vaultKey: TODAY_KEY, tileIndex: index })
          .expect(200),
      );
    }

    const final = responses[responses.length - 1]!.body;
    expect(final.session.status).toBe('WON');
    expect(final.session.probes).toHaveLength(4);
    expect(final.session.lockedTiers).toHaveLength(TARGET_COUNT);
    expect(final.session.remainingProbes).toBe(2);
    expect(final.solution.status).toBe('WON');
    expect(final.solution.targets).toHaveLength(TARGET_COUNT);
    expect(final.profile.currentStreak).toBe(3);
    expect(final.profile.bestStreak).toBe(4);
    expect(final.profile.flair.key).toBe('SIGNAL_RUNNER');
    expect(final.profile.totalWins).toBe(3);
    expect(final.flairUpgraded).not.toBeNull();
    expect(final.flairUpgraded.key).toBe('SIGNAL_RUNNER');
    expect(final.heatmap.totalProbes).toBe(4);
    expect(final.heatmap.sessions).toBe(1);
    expect(final.percentile).toBeGreaterThanOrEqual(1);
    expect(final.message).toMatch(/Vault breached/);

    const heat = await harness.store.hGetAll(KEYS.heatmap(TODAY_KEY));
    expect(Number(heat.probes)).toBe(4);
    expect(Number(heat.sessions)).toBe(1);
    expect(Number(heat.h4)).toBe(1);
    for (const index of targets) {
      expect(Number(heat[`t${index}`])).toBe(1);
    }

    const session = await harness.store.getString(KEYS.userDay(harness.userId, TODAY_KEY));
    expect(session).toBeTruthy();
    expect(JSON.parse(session!).status).toBe('WON');

    const board = await harness.store.hGetAll(KEYS.leaderboard);
    expect(Object.keys(board)).toContain(harness.userId);

    const profile = await harness.readProfile();
    expect(profile?.currentStreak).toBe(3);
    expect(profile?.lastWinDay).toBe(TODAY_KEY);
    expect(profile?.flairTier).toBe('SIGNAL_RUNNER');

    // Streak must not double-count on replaying the same day.
    await request(harness.server)
      .post('/api/demo/scenario')
      .send({ scenario: 'reset_session', vaultKey: TODAY_KEY })
      .expect(200);
    for (const index of targets) {
      await request(harness.server)
        .post('/api/probe')
        .send({ vaultKey: TODAY_KEY, tileIndex: index })
        .expect(200);
    }
    const replayProfile = await harness.readProfile();
    expect(replayProfile?.currentStreak).toBe(3);
    expect(replayProfile?.totalWins).toBe(4);
  });
});

describe('POST /api/probe — loss and validation', () => {
  it('seals the vault after six misses and reveals the solution', async () => {
    const harness = boot();
    const misses = missIndices(MAX_PROBES);
    const responses: request.Response[] = [];
    for (const index of misses) {
      responses.push(
        await request(harness.server)
          .post('/api/probe')
          .send({ vaultKey: TODAY_KEY, tileIndex: index })
          .expect(200),
      );
    }
    const final = responses[responses.length - 1]!.body;
    expect(final.session.status).toBe('LOST');
    expect(final.session.probes).toHaveLength(MAX_PROBES);
    expect(final.session.remainingProbes).toBe(0);
    expect(final.session.lockedTiers).toHaveLength(0);
    expect(final.solution.status).toBe('LOST');
    expect(final.solution.targets).toHaveLength(TARGET_COUNT);
    expect(final.profile.currentStreak).toBe(0);
    expect(final.message).toMatch(/Vault sealed/);

    const heat = await harness.store.hGetAll(KEYS.heatmap(TODAY_KEY));
    expect(Number(heat.sessions)).toBe(1);
    expect(Number(heat.h6)).toBe(1);
    expect(Number(heat.probes)).toBe(MAX_PROBES);
  });

  it('rejects duplicate probes, out-of-range indices and post-game probes', async () => {
    const harness = boot();
    const misses = missIndices(MAX_PROBES);

    await request(harness.server)
      .post('/api/probe')
      .send({ vaultKey: TODAY_KEY, tileIndex: misses[0] })
      .expect(200);

    const duplicate = await request(harness.server)
      .post('/api/probe')
      .send({ vaultKey: TODAY_KEY, tileIndex: misses[0] })
      .expect(400);
    expect(duplicate.body.code).toBe('DUPLICATE_PROBE');
    expect(duplicate.body.error).toContain('already probed');

    const outOfRange = await request(harness.server)
      .post('/api/probe')
      .send({ vaultKey: TODAY_KEY, tileIndex: 25 })
      .expect(400);
    expect(outOfRange.body.code).toBe('INVALID_TILE');

    const nonNumeric = await request(harness.server)
      .post('/api/probe')
      .send({ vaultKey: TODAY_KEY, tileIndex: 'A1' })
      .expect(400);
    expect(nonNumeric.body.code).toBe('BAD_REQUEST');

    for (const index of misses.slice(1)) {
      await request(harness.server)
        .post('/api/probe')
        .send({ vaultKey: TODAY_KEY, tileIndex: index })
        .expect(200);
    }

    const afterGame = await request(harness.server)
      .post('/api/probe')
      .send({ vaultKey: TODAY_KEY, tileIndex: missIndices(7)[6] })
      .expect(409);
    expect(afterGame.body.code).toBe('ROUND_COMPLETE');

    const heat = await harness.store.hGetAll(KEYS.heatmap(TODAY_KEY));
    expect(Number(heat.probes)).toBe(MAX_PROBES);
  });
});

describe('POST /api/demo/scenario', () => {
  it('seeds realistic community telemetry and a five-player streak board', async () => {
    const harness = boot();
    const response = await request(harness.server)
      .post('/api/demo/scenario')
      .send({ scenario: 'seed_community', vaultKey: TODAY_KEY })
      .expect(200);

    const body = response.body;
    expect(body.scenario).toBe('seed_community');
    expect(body.state.heatmap.totalProbes).toBeGreaterThan(1000);
    expect(body.state.heatmap.sessions).toBeGreaterThan(100);
    expect(body.state.heatmap.tiles).toHaveLength(25);
    const hot = body.state.heatmap.tiles.filter((tile: { percent: number }) => tile.percent > 0);
    expect(hot).toHaveLength(25);
    expect(body.state.heatmap.hottestIndex).not.toBeNull();
    expect(body.state.leaderboard).toHaveLength(5);
    expect(body.state.leaderboard[0].streak).toBeGreaterThanOrEqual(body.state.leaderboard[4].streak);
    expect(body.state.leaderboard[0].snoovatarUrl).toMatch(/^https:\/\//);

    const heat = await harness.store.hGetAll(KEYS.heatmap(TODAY_KEY));
    expect(Number(heat.probes)).toBe(body.state.heatmap.totalProbes);
  });

  it('resets a session so a judge can replay immediately', async () => {
    const harness = boot();
    const misses = missIndices(2);
    for (const index of misses) {
      await request(harness.server)
        .post('/api/probe')
        .send({ vaultKey: TODAY_KEY, tileIndex: index })
        .expect(200);
    }

    const response = await request(harness.server)
      .post('/api/demo/scenario')
      .send({ scenario: 'reset_session', vaultKey: TODAY_KEY })
      .expect(200);

    expect(response.body.state.session.probes).toEqual([]);
    expect(response.body.state.session.status).toBe('ACTIVE');
    expect(response.body.state.session.remainingProbes).toBe(MAX_PROBES);

    const session = await harness.store.getString(KEYS.userDay(harness.userId, TODAY_KEY));
    expect(JSON.parse(session!).probes).toEqual([]);
  });

  it('primes a two-day streak so the next win crosses the flair threshold', async () => {
    const harness = boot();
    const response = await request(harness.server)
      .post('/api/demo/scenario')
      .send({ scenario: 'prime_streak', vaultKey: TODAY_KEY })
      .expect(200);

    expect(response.body.state.session.probes).toEqual([]);
    expect(response.body.state.profile.currentStreak).toBe(2);
    expect(response.body.state.profile.flair.key).toBe('INITIATE');
  });

  it('auto-solves in four probes and surfaces victory, flair and heatmap state', async () => {
    const harness = boot();
    const response = await request(harness.server)
      .post('/api/demo/scenario')
      .send({ scenario: 'auto_solve_demo', vaultKey: TODAY_KEY })
      .expect(200);

    const body = response.body;
    expect(body.scenario).toBe('auto_solve_demo');
    expect(body.sequence).toHaveLength(4);
    expect(body.state.session.status).toBe('WON');
    expect(body.state.session.probes).toHaveLength(4);
    expect(body.state.session.lockedTiers).toHaveLength(TARGET_COUNT);
    expect(body.solution).not.toBeNull();
    expect(body.solution.targets).toHaveLength(TARGET_COUNT);
    expect(body.state.heatmap.totalProbes).toBeGreaterThanOrEqual(4);
    expect(body.state.leaderboard.length).toBeGreaterThanOrEqual(1);
    expect(body.state.percentile).toBeGreaterThan(0);
    expect(body.message).toMatch(/Auto-solve complete/);

    const heat = await harness.store.hGetAll(KEYS.heatmap(TODAY_KEY));
    expect(Number(heat.sessions)).toBe(1);
  });

  it('rejects unknown scenarios', async () => {
    const harness = boot();
    const response = await request(harness.server)
      .post('/api/demo/scenario')
      .send({ scenario: 'summon_demon', vaultKey: TODAY_KEY })
      .expect(400);
    expect(response.body.code).toBe('BAD_REQUEST');
  });
});

describe('POST /api/share-comment', () => {
  it('refuses to share an unfinished vault', async () => {
    const harness = boot();
    const response = await request(harness.server)
      .post('/api/share-comment')
      .send({ vaultKey: TODAY_KEY })
      .expect(400);
    expect(response.body.code).toBe('NOT_READY');
  });

  it('posts a spoiler-free signal card after victory', async () => {
    const harness = boot();
    const vault = vaultForToday();
    for (const target of vault.targets) {
      await request(harness.server)
        .post('/api/probe')
        .send({ vaultKey: TODAY_KEY, tileIndex: target.index })
        .expect(200);
    }

    const response = await request(harness.server)
      .post('/api/share-comment')
      .send({ vaultKey: TODAY_KEY })
      .expect(200);

    const body = response.body;
    expect(body.posted).toBe(true);
    expect(body.commentId).toMatch(/^t1_local_/);
    expect(body.permalink).toContain('threadlock_dev');
    expect(body.text).toContain(vault.vaultId);
    expect(body.text).toContain('4/6');
    expect(body.text).toContain('VAULT BREACHED');
    expect(body.text).not.toMatch(/(^|[^A-Za-z0-9])([A-E][1-5])(?![0-9])/);
    for (const target of vault.targets) {
      const label = vault.tiles[target.index]!.label.toUpperCase();
      expect(body.text.toUpperCase()).not.toContain(label);
      expect(body.text.toUpperCase()).not.toContain(vault.tiles[target.index]!.coordinate);
    }
    expect(harness.gateway.previewComments()[0]?.text).toBe(body.text);
  });
});

/**
 * Stub gateway for menu failure paths: `identity` and `createVaultPost` are the
 * only calls the post-creation flow makes.
 */
function menuGateway(overrides: Partial<RedditGateway>): RedditGateway {
  return {
    identity: async () => ({
      userId: 'local:mod',
      username: 'mod',
      snoovatarUrl: null,
      postId: null,
      subredditName: 'threadlock_dev',
      isLocal: true,
    }),
    snoovatar: async () => null,
    setUserFlair: async () => ({ applied: true, reason: 'stub' }),
    submitComment: async () => ({ posted: false, commentId: null, permalink: null, reason: 'stub' }),
    createVaultPost: async () => ({ posted: true, postId: 't3_stub', url: null, reason: 'stub' }),
    ...overrides,
  };
}

function menuApp(gateway: RedditGateway) {
  return createApiApp({
    resolveDeps: () => ({ store: new MemoryStore(), gateway }),
    now: () => FIXED_NOW,
  });
}

describe('POST /internal/menu/post-create', () => {
  it('creates the post and returns an absolute Reddit navigateTo URL', async () => {
    const harness = boot();
    const response = await request(harness.server)
      .post('/internal/menu/post-create')
      .expect(200);

    expect(response.headers['content-type']).toContain('application/json');
    expect(response.body).toEqual({
      navigateTo: 'https://www.reddit.com/r/threadlock_dev/comments/local_preview/',
    });
    expect(response.body).not.toHaveProperty('showToast');
    expect(response.body.navigateTo).toMatch(/^https:\/\/www\.reddit\.com\/r\/[^/]+\/comments\/[^/]+\/$/);
  });

  it('reports a rejected submission as a showToast UIResponse', async () => {
    const app = menuApp(
      menuGateway({
        createVaultPost: async () => ({
          posted: false,
          postId: null,
          url: null,
          reason: 'Post failed: SUBMIT_POST permission missing',
        }),
      }),
    );
    const response = await app.request('/internal/menu/post-create', { method: 'POST' });

    expect(response.status).toBe(200);
    const body = (await response.json()) as { showToast?: string; navigateTo?: string };
    expect(body.navigateTo).toBeUndefined();
    expect(body.showToast).toBe('Post failed: SUBMIT_POST permission missing');
  });

  it('never throws a 500 when the Reddit client explodes — it returns showToast', async () => {
    const app = menuApp(
      menuGateway({
        identity: async () => {
          throw new Error('reddit submission blocked');
        },
      }),
    );
    const response = await app.request('/internal/menu/post-create', { method: 'POST' });

    expect(response.status).toBe(200);
    const body = (await response.json()) as { showToast?: string; navigateTo?: string };
    expect(body.navigateTo).toBeUndefined();
    expect(body.showToast).toContain('reddit submission blocked');
  });
});

describe('GET /api/health', () => {
  it('reports a live relay', async () => {
    const harness = boot();
    const response = await request(harness.server).get('/api/health').expect(200);
    expect(response.body.status).toBe('ok');
    expect(response.body.game).toBe('THREADLOCK');
  });
});
