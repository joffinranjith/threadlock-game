/**
 * Local standalone server.
 *
 * Runs the exact same Hono app as production with an in-memory Redis stand-in and
 * a local Reddit gateway. Used by `npm start`, by `npm run dev` (Vite proxies
 * /api here) and by the judge demo. `?userId=` / `x-threadlock-user` only take
 * effect in this file — never in the Devvit entrypoint, where identity always
 * comes from Reddit.
 */

import { serve } from '@hono/node-server';
import { createApiApp } from './app';
import { MemoryStore } from './redisStore';
import { LocalRedditGateway } from './redditService';

// Deterministic ports: the Vite proxy, docs and the judge script all assume 8787.
// A generic PORT/HOST is not honoured because dev containers often inject one.
const PORT = Number(process.env.THREADLOCK_PORT ?? 8787);
const HOST = process.env.THREADLOCK_HOST ?? '127.0.0.1';

const store = new MemoryStore();

const app = createApiApp({
  resolveDeps: (c) => {
    const requestedUser = c.req.header('x-threadlock-user') ?? c.req.query('userId');
    const username = (requestedUser ?? 'vault_architect').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 32) || 'vault_architect';
    return {
      store,
      gateway: new LocalRedditGateway({
        userId: `local:${username}`,
        username,
        subredditName: process.env.THREADLOCK_SUBREDDIT ?? 'threadlock_dev',
      }),
    };
  },
});

serve({ fetch: app.fetch, port: PORT, hostname: HOST }, (info) => {
  console.info(`[threadlock] local vault relay listening on http://${HOST}:${info.port}`);
  console.info('[threadlock] try GET /api/init and POST /api/demo/scenario');
});
