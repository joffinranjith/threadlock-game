/**
 * Hono API surface for THREADLOCK.
 *
 * Every route is `/api/...` as required by the Devvit Web runtime. Dependencies
 * are resolved per request so the Devvit adapter can read request-scoped context
 * while tests and local mode inject deterministic fakes.
 */

import { Hono } from 'hono';
import type { Context } from 'hono';
import type { ApiError, DemoScenario } from '@shared/types';
import { ThreadlockError, ThreadlockService } from './gameService';
import type { KeyValueStore } from './redisStore';
import type { RedditGateway } from './redditService';

export interface ApiDeps {
  readonly store: KeyValueStore;
  readonly gateway: RedditGateway;
}

export interface CreateApiOptions {
  readonly resolveDeps: (c: Context) => ApiDeps | Promise<ApiDeps>;
  readonly now?: () => number;
  /** Deterministic clock for tests / local mode. */
  readonly serviceFactory?: (deps: ApiDeps) => ThreadlockService;
}

type AppEnv = {
  Variables: {
    deps: ApiDeps;
    service: ThreadlockService;
  };
};

const DEMO_SCENARIOS: readonly DemoScenario[] = [
  'seed_community',
  'reset_session',
  'prime_streak',
  'auto_solve_demo',
];

/** Devvit menu/trigger response contract (`UiResponse`). */
type MenuUiResponse = { showToast: string } | { navigateTo: string };

function errorResponse(c: Context, error: unknown) {
  if (error instanceof ThreadlockError) {
    const payload: ApiError = { error: error.message, code: error.code };
    return c.json(payload, error.status as 400);
  }
  console.error('[threadlock] unhandled error', error);
  const payload: ApiError = {
    error: 'The vault relay dropped that signal. Try again.',
    code: 'INTERNAL',
  };
  return c.json(payload, 500);
}

export function createApiApp(options: CreateApiOptions): Hono<AppEnv> {
  const app = new Hono<AppEnv>();

  const attachRequestContext = async (c: Context<AppEnv>, next: () => Promise<void>) => {
    const deps = await options.resolveDeps(c as unknown as Context);
    c.set('deps', deps);
    c.set(
      'service',
      options.serviceFactory?.(deps) ??
        new ThreadlockService({ store: deps.store, gateway: deps.gateway, now: options.now }),
    );
    await next();
  };

  // Game API and the Devvit internal endpoints (menu actions, triggers) share the
  // same request-scoped dependencies. Without the `/internal/*` mount the menu
  // handler would run with no service and fail with a 500, which Reddit surfaces
  // as "Something went wrong".
  app.use('/api/*', attachRequestContext);
  app.use('/internal/*', attachRequestContext);

  app.get('/api/health', (c) =>
    c.json({
      status: 'ok',
      game: 'THREADLOCK',
      version: '1.0.0',
      serverTime: options.now ? options.now() : Date.now(),
    }),
  );

  app.get('/api/init', async (c) => {
    try {
      const vaultKey = c.req.query('vaultKey') ?? null;
      const payload = await c.get('service').init({ vaultKey });
      c.header('cache-control', 'no-store');
      return c.json(payload);
    } catch (error) {
      return errorResponse(c, error);
    }
  });

  app.post('/api/probe', async (c) => {
    try {
      const body = (await c.req.json().catch(() => null)) as
        | { vaultKey?: unknown; tileIndex?: unknown }
        | null;
      if (!body || typeof body.tileIndex !== 'number') {
        throw new ThreadlockError('BAD_REQUEST', 'Body must include a numeric tileIndex.', 400);
      }
      const vaultKey = typeof body.vaultKey === 'string' ? body.vaultKey : null;
      const payload = await c.get('service').probe({ vaultKey, tileIndex: body.tileIndex });
      c.header('cache-control', 'no-store');
      return c.json(payload);
    } catch (error) {
      return errorResponse(c, error);
    }
  });

  app.post('/api/share-comment', async (c) => {
    try {
      const body = (await c.req.json().catch(() => ({}))) as { vaultKey?: unknown } | null;
      const vaultKey = typeof body?.vaultKey === 'string' ? body.vaultKey : null;
      const payload = await c.get('service').shareComment({ vaultKey });
      return c.json(payload);
    } catch (error) {
      return errorResponse(c, error);
    }
  });

  app.post('/api/demo/scenario', async (c) => {
    try {
      const body = (await c.req.json().catch(() => null)) as
        | { scenario?: unknown; vaultKey?: unknown }
        | null;
      const scenario = body?.scenario;
      if (typeof scenario !== 'string' || !DEMO_SCENARIOS.includes(scenario as DemoScenario)) {
        throw new ThreadlockError(
          'BAD_REQUEST',
          'scenario must be seed_community, reset_session, prime_streak or auto_solve_demo.',
          400,
        );
      }
      const vaultKey = typeof body?.vaultKey === 'string' ? body.vaultKey : null;
      const payload = await c.get('service').demo({ scenario: scenario as DemoScenario, vaultKey });
      return c.json(payload);
    } catch (error) {
      return errorResponse(c, error);
    }
  });

  /**
   * Devvit menu action (`menu.items[].endpoint` in devvit.json). The response body
   * must be a Devvit `UiResponse` — `{ showToast }` or `{ navigateTo }` — always
   * with a 2xx status, otherwise Reddit shows its generic "Something went wrong".
   * `navigateTo` must be an absolute HTTPS Reddit URL.
   */
  app.post('/internal/menu/post-create', async (c) => {
    try {
      const result = await c.get('service').createPost();

      if (result.status === 'success' && result.postId) {
        const postId = result.postId.replace(/^t3_/, '');
        const navigateTo = `https://www.reddit.com/r/${result.subredditName}/comments/${postId}/`;
        c.header('cache-control', 'no-store');
        return c.json({ navigateTo } satisfies MenuUiResponse, 200);
      }

      return c.json(
        { showToast: result.message || 'Could not create the vault post.' } satisfies MenuUiResponse,
        200,
      );
    } catch (error) {
      console.error('[threadlock] menu post-create failed', error);
      const detail = error instanceof Error ? error.message : String(error);
      return c.json(
        { showToast: `Could not create the vault post: ${detail}` } satisfies MenuUiResponse,
        200,
      );
    }
  });

  app.notFound((c) => c.json({ error: 'Unknown THREADLOCK endpoint.', code: 'BAD_REQUEST' }, 404));

  return app;
}
