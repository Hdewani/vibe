import type { ScoreWeights } from './types';

const num = (v: string | undefined, fallback: number) => {
  const n = Number(v);
  return Number.isFinite(n) && n > 0 ? n : fallback;
};

export type VibeMode = 'live' | 'demo';

export const config = {
  get mode(): VibeMode {
    return process.env.VIBE_MODE === 'demo' ? 'demo' : 'live';
  },
  get enabledSources(): string[] {
    return (process.env.VIBE_ENABLED_SOURCES ?? '')
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
  },
  llm: {
    get provider(): 'openai' | 'anthropic' | 'none' {
      const p = (process.env.LLM_PROVIDER ?? 'openai').toLowerCase();
      if (p === 'anthropic' && process.env.ANTHROPIC_API_KEY) return 'anthropic';
      if (p === 'openai' && process.env.OPENAI_API_KEY) return 'openai';
      // Be forgiving: if the declared provider has no key but the other does, use it.
      if (process.env.OPENAI_API_KEY) return 'openai';
      if (process.env.ANTHROPIC_API_KEY) return 'anthropic';
      return 'none';
    },
    get openaiKey() {
      return process.env.OPENAI_API_KEY ?? '';
    },
    get openaiModel() {
      return process.env.OPENAI_MODEL || 'gpt-4o-mini';
    },
    get anthropicKey() {
      return process.env.ANTHROPIC_API_KEY ?? '';
    },
    get anthropicModel() {
      return process.env.ANTHROPIC_MODEL || 'claude-sonnet-4-5';
    },
  },
  search: {
    get provider() {
      return (process.env.SEARCH_PROVIDER ?? 'none').toLowerCase();
    },
    get apiKey() {
      return process.env.SEARCH_API_KEY ?? '';
    },
    get productProvider() {
      return (process.env.PRODUCT_SEARCH_PROVIDER ?? '').toLowerCase();
    },
    get productApiKey() {
      return process.env.PRODUCT_SEARCH_API_KEY ?? '';
    },
  },
  affiliate: {
    get amazonTag() {
      return process.env.AFFILIATE_AMAZON_TAG ?? '';
    },
    get networkSubId() {
      return process.env.AFFILIATE_NETWORK_SUBID ?? '';
    },
  },
  get sourceTimeoutMs() {
    return num(process.env.SOURCE_TIMEOUT_MS, 9000);
  },
  get cacheTtlSeconds() {
    return num(process.env.SEARCH_CACHE_TTL_S, 900);
  },
  get maxConcurrency() {
    return num(process.env.MAX_CONCURRENT_SOURCE_REQUESTS, 8);
  },
  get rateLimitPerMinute() {
    return num(process.env.RATE_LIMIT_PER_MINUTE, 30);
  },
  get databaseUrl() {
    return process.env.DATABASE_URL ?? '';
  },
  get redisUrl() {
    return process.env.REDIS_URL ?? '';
  },
};

/**
 * Vibe Match weights. Sum to 1.0. Overridable per-request so the ranking
 * can be re-tuned live (e.g. "make it warmer" bumps weatherFit).
 */
export const DEFAULT_WEIGHTS: ScoreWeights = {
  intentMatch: 0.3,
  budgetFit: 0.2,
  styleMatch: 0.15,
  occasionFit: 0.1,
  weatherFit: 0.1,
  userPreferences: 0.05,
  productQuality: 0.05,
  availability: 0.05,
};

export function normalizeWeights(w: Partial<ScoreWeights>): ScoreWeights {
  const merged = { ...DEFAULT_WEIGHTS, ...w };
  const total = Object.values(merged).reduce((a, b) => a + b, 0);
  if (total <= 0) return DEFAULT_WEIGHTS;
  const out = {} as ScoreWeights;
  (Object.keys(merged) as (keyof ScoreWeights)[]).forEach((k) => {
    out[k] = merged[k] / total;
  });
  return out;
}
