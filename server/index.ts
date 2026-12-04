/**
 * Devvit Web server entrypoint.
 *
 * Bundled to CommonJS by `vite.server.config.ts` and loaded by the Devvit runtime.
 * `@devvit/web/server` supplies the request-scoped context, the Reddit client and
 * the Redis client; this file is the only place that knows about them.
 */

import { createServer, getServerPort, context, reddit, redis } from '@devvit/web/server';
import { serve } from '@hono/node-server';
import { createApiApp } from './app';
import { createDevvitStore, type RedisLike } from './redisStore';
import {
  createDevvitGateway,
  type DevvitContextLike,
  type DevvitRedditLike,
} from './redditService';

const app = createApiApp({
  resolveDeps: () => ({
    store: createDevvitStore(redis as unknown as RedisLike),
    gateway: createDevvitGateway(
      reddit as unknown as DevvitRedditLike,
      context as unknown as DevvitContextLike,
    ),
  }),
});

serve({
  fetch: app.fetch,
  createServer,
  port: getServerPort(),
});
