import { cacheStats } from '@/lib/cache';
import { config } from '@/lib/config';
import { llmDescription } from '@/lib/llm/client';
import { searchProviderName } from '@/lib/search/providers';
import { D2C_BRANDS, UNSUPPORTED_DIRECT_SOURCES } from '@/lib/sources/catalog';
import { activeSources, inactiveSources } from '@/lib/sources/registry';
import { listSearches } from '@/lib/store';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * GET /api/sources — honest, live status of every data source.
 * Health is derived from real recent search outcomes, not from a static list.
 */
export async function GET() {
  const searches = await listSearches(undefined, 40);
  const stats = new Map<string, { ok: number; fail: number; latency: number[]; label: string }>();

  for (const s of searches) {
    for (const outcome of s.sources) {
      const entry = stats.get(outcome.sourceId) ?? { ok: 0, fail: 0, latency: [], label: outcome.sourceLabel };
      if (outcome.status === 'ok') entry.ok += 1;
      else if (outcome.status !== 'empty') entry.fail += 1;
      entry.latency.push(outcome.latencyMs);
      stats.set(outcome.sourceId, entry);
    }
  }

  const active = activeSources().map((s) => {
    const st = stats.get(s.id);
    const total = st ? st.ok + st.fail : 0;
    const successRate = total ? st!.ok / total : null;
    const health = successRate === null ? 'unknown' : successRate >= 0.8 ? 'healthy' : successRate >= 0.4 ? 'degraded' : 'down';
    return {
      id: s.id,
      label: s.label,
      origin: s.origin,
      enabled: true,
      health,
      successRate,
      samples: total,
      avgLatencyMs: st?.latency.length ? Math.round(st.latency.reduce((a, b) => a + b, 0) / st.latency.length) : null,
    };
  });

  return Response.json({
    mode: config.mode,
    llm: llmDescription(),
    searchProvider: searchProviderName(),
    cache: cacheStats(),
    active,
    inactive: inactiveSources(),
    d2cBrandCount: D2C_BRANDS.length,
    unsupported: UNSUPPORTED_DIRECT_SOURCES,
  });
}
