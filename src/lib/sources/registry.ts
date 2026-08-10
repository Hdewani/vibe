import { config } from '../config';
import type { ProductSource } from '../types';
import { DemoSource } from './demo';
import { marketplaceSources } from './marketplace';
import { ShopifyD2CSource } from './shopify';

// ---------------------------------------------------------------------------
// Source registry — the plug-in point for new providers.
//
// To add a source: implement ProductSource and push it here. Nothing else in
// the pipeline needs to change.
// ---------------------------------------------------------------------------

let overrides: ProductSource[] | null = null;

/** Test hook: replace the registry with fakes. */
export function __setSources(sources: ProductSource[] | null) {
  overrides = sources;
}

export function allSources(): ProductSource[] {
  if (overrides) return overrides;
  if (config.mode === 'demo') return [new DemoSource()];
  return [new ShopifyD2CSource(), ...marketplaceSources()];
}

/** Sources that will actually be queried for this run. */
export function activeSources(): ProductSource[] {
  const enabled = config.enabledSources;
  const all = allSources();
  const filtered = enabled.length ? all.filter((s) => enabled.includes(s.id)) : all;
  return filtered.filter((s) => s.isConfigured());
}

/** Sources that exist but cannot run, with the reason — surfaced in the UI. */
export function inactiveSources(): { id: string; label: string; reason: string }[] {
  const enabled = config.enabledSources;
  return allSources()
    .filter((s) => !s.isConfigured() || (enabled.length > 0 && !enabled.includes(s.id)))
    .map((s) => ({
      id: s.id,
      label: s.label,
      reason: s.unavailableReason?.() ?? 'Disabled by VIBE_ENABLED_SOURCES.',
    }));
}
