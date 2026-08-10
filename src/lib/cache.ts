import { config } from './config';

// ---------------------------------------------------------------------------
// Cache with a Redis-shaped interface.
//
// Default: in-process LRU + TTL (zero setup, correct for a single node).
// Set REDIS_URL and the same interface is backed by Redis — the call sites do
// not change. Caching matters here because repeated searches must not hammer
// merchant endpoints.
// ---------------------------------------------------------------------------

type Entry = { value: unknown; expiresAt: number };

const MAX_ENTRIES = 500;
const store = new Map<string, Entry>();

let redis: { get(k: string): Promise<string | null>; set(k: string, v: string, mode: string, ttl: number): Promise<unknown> } | null = null;
let redisTried = false;

async function getRedis() {
  if (redisTried || !config.redisUrl) return redis;
  redisTried = true;
  try {
    // Optional peer dependency — absent by default so the app installs clean.
    const mod = (await import(/* webpackIgnore: true */ 'ioredis' as string).catch(() => null)) as
      | { default: new (url: string) => typeof redis }
      | null;
    if (mod?.default) redis = new mod.default(config.redisUrl) as typeof redis;
  } catch {
    redis = null;
  }
  return redis;
}

function evictIfNeeded() {
  if (store.size <= MAX_ENTRIES) return;
  const now = Date.now();
  for (const [k, v] of store) if (v.expiresAt < now) store.delete(k);
  while (store.size > MAX_ENTRIES) {
    const oldest = store.keys().next().value;
    if (oldest === undefined) break;
    store.delete(oldest);
  }
}

export async function cacheGet<T>(key: string): Promise<T | null> {
  const r = await getRedis();
  if (r) {
    try {
      const raw = await r.get(key);
      return raw ? (JSON.parse(raw) as T) : null;
    } catch {
      /* fall through to memory */
    }
  }
  const hit = store.get(key);
  if (!hit) return null;
  if (hit.expiresAt < Date.now()) {
    store.delete(key);
    return null;
  }
  // refresh recency
  store.delete(key);
  store.set(key, hit);
  return hit.value as T;
}

export async function cacheSet<T>(key: string, value: T, ttlSeconds = config.cacheTtlSeconds): Promise<void> {
  const r = await getRedis();
  if (r) {
    try {
      await r.set(key, JSON.stringify(value), 'EX', ttlSeconds);
      return;
    } catch {
      /* fall through to memory */
    }
  }
  store.set(key, { value, expiresAt: Date.now() + ttlSeconds * 1000 });
  evictIfNeeded();
}

/** Single-flight wrapper: concurrent misses for the same key share one fetch. */
const inflight = new Map<string, Promise<unknown>>();

export async function cached<T>(key: string, ttlSeconds: number, fn: () => Promise<T>): Promise<T> {
  const hit = await cacheGet<T>(key);
  if (hit !== null) return hit;
  const existing = inflight.get(key);
  if (existing) return existing as Promise<T>;
  const p = (async () => {
    try {
      const value = await fn();
      await cacheSet(key, value, ttlSeconds);
      return value;
    } finally {
      inflight.delete(key);
    }
  })();
  inflight.set(key, p);
  return p;
}

export function cacheStats() {
  return { backend: redis ? 'redis' : 'memory', entries: store.size };
}

/** Test helper. */
export function __clearCache() {
  store.clear();
  inflight.clear();
}
