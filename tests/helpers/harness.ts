import { createServer, type Server } from 'node:http';
import { getRequestListener } from '@hono/node-server';
import { createApiApp } from '../../server/app';
import { KEYS } from '../../server/gameService';
import { MemoryStore } from '../../server/redisStore';
import { LocalRedditGateway } from '../../server/redditService';
import type { UserProfile } from '@shared/types';

export const FIXED_NOW = Date.parse('2026-12-04T12:00:00.000Z');
export const TODAY_KEY = '2026-12-04';
export const YESTERDAY_KEY = '2026-12-03';

export interface HarnessOptions {
  readonly username?: string;
  readonly subredditName?: string;
  readonly now?: number;
}

export interface Harness {
  readonly app: ReturnType<typeof createApiApp>;
  readonly store: MemoryStore;
  readonly gateway: LocalRedditGateway;
  readonly server: Server;
  readonly now: number;
  readonly userId: string;
  readonly username: string;
  readonly subredditName: string;
  seedProfile(patch: Partial<UserProfile>): Promise<void>;
  readProfile(): Promise<UserProfile | null>;
  close(): Promise<void>;
}

export function createHarness(options: HarnessOptions = {}): Harness {
  const username = options.username ?? 'vault_hunter';
  const subredditName = options.subredditName ?? 'threadlock_dev';
  const now = options.now ?? FIXED_NOW;
  const store = new MemoryStore();
  const userId = `local:${username}`;
  const gateway = new LocalRedditGateway({ userId, username, subredditName });

  const app = createApiApp({
    resolveDeps: () => ({ store, gateway }),
    now: () => now,
  });

  const server = createServer(getRequestListener(app.fetch));

  return {
    app,
    store,
    gateway,
    server,
    now,
    userId,
    username,
    subredditName,
    async seedProfile(patch) {
      const profile: UserProfile = {
        userId,
        username,
        currentStreak: 0,
        bestStreak: 0,
        lastWinDay: null,
        totalWins: 0,
        totalPlays: 0,
        flairTier: 'INITIATE',
        snoovatarUrl: null,
        updatedAt: now,
        ...patch,
      };
      await store.setString(KEYS.profile(userId), JSON.stringify(profile));
    },
    async readProfile() {
      const raw = await store.getString(KEYS.profile(userId));
      return raw ? (JSON.parse(raw) as UserProfile) : null;
    },
    async close() {
      if (!server.listening) return;
      await new Promise<void>((resolve, reject) => {
        server.close((error) => (error ? reject(error) : resolve()));
      });
    },
  };
}

export function fetchAdapter(app: Harness['app']): typeof fetch {
  return async (input, init) => app.request(String(input), init as RequestInit);
}
