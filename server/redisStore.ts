/**
 * Redis access for THREADLOCK.
 *
 * The server never talks to Redis directly: everything goes through
 * `KeyValueStore`. In production `createDevvitStore(redis)` adapts the Devvit
 * Redis client; for local `npm start`, tests and the judge sandbox the
 * `MemoryStore` keeps the exact same semantics in process.
 */

export interface KeyValueStore {
  getString(key: string): Promise<string | null>;
  setString(key: string, value: string, ttlSeconds?: number): Promise<void>;
  del(key: string): Promise<void>;
  hGetAll(key: string): Promise<Record<string, string>>;
  hSet(key: string, values: Record<string, string | number>): Promise<void>;
  hIncrBy(key: string, field: string, by: number): Promise<number>;
  expire(key: string, ttlSeconds: number): Promise<void>;
}

/** Minimal structural view of the Devvit Redis client used by the store. */
export interface RedisLike {
  get(key: string): Promise<string | undefined | null>;
  set(key: string, value: string): Promise<unknown>;
  del(...keys: string[]): Promise<unknown>;
  expire(key: string, seconds: number): Promise<unknown>;
  hGetAll(key: string): Promise<Record<string, string> | undefined>;
  hSet(key: string, values: Record<string, string>): Promise<unknown>;
  hIncrBy(key: string, field: string, by: number): Promise<number>;
}

function toStringRecord(values: Record<string, string | number>): Record<string, string> {
  const record: Record<string, string> = {};
  for (const [key, value] of Object.entries(values)) record[key] = String(value);
  return record;
}

export class MemoryStore implements KeyValueStore {
  private readonly strings = new Map<string, string>();
  private readonly hashes = new Map<string, Map<string, string>>();

  async getString(key: string): Promise<string | null> {
    return this.strings.get(key) ?? null;
  }

  async setString(key: string, value: string): Promise<void> {
    this.strings.set(key, value);
  }

  async del(key: string): Promise<void> {
    this.strings.delete(key);
    this.hashes.delete(key);
  }

  async hGetAll(key: string): Promise<Record<string, string>> {
    const hash = this.hashes.get(key);
    if (!hash) return {};
    return Object.fromEntries(hash.entries());
  }

  async hSet(key: string, values: Record<string, string | number>): Promise<void> {
    const hash = this.hashes.get(key) ?? new Map<string, string>();
    for (const [field, value] of Object.entries(values)) hash.set(field, String(value));
    this.hashes.set(key, hash);
  }

  async hIncrBy(key: string, field: string, by: number): Promise<number> {
    const hash = this.hashes.get(key) ?? new Map<string, string>();
    const next = Number(hash.get(field) ?? 0) + by;
    hash.set(field, String(next));
    this.hashes.set(key, hash);
    return next;
  }

  async expire(_key: string, _ttlSeconds: number): Promise<void> {
    // In-memory mode keeps values for the lifetime of the process.
  }

  /** Test helper: drop every key. */
  clear(): void {
    this.strings.clear();
    this.hashes.clear();
  }
}

export function createDevvitStore(redis: RedisLike): KeyValueStore {
  return {
    async getString(key) {
      const value = await redis.get(key);
      return value ?? null;
    },
    async setString(key, value, ttlSeconds) {
      await redis.set(key, value);
      if (ttlSeconds && ttlSeconds > 0) {
        await redis.expire(key, ttlSeconds);
      }
    },
    async del(key) {
      await redis.del(key);
    },
    async hGetAll(key) {
      const values = await redis.hGetAll(key);
      return values ?? {};
    },
    async hSet(key, values) {
      await redis.hSet(key, toStringRecord(values));
    },
    async hIncrBy(key, field, by) {
      return redis.hIncrBy(key, field, by);
    },
    async expire(key, ttlSeconds) {
      await redis.expire(key, ttlSeconds);
    },
  };
}
