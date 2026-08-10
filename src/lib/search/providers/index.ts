import { config } from '../../config';
import type { SearchProvider } from '../../types';
import { ExaProvider } from './exa';
import { SerpApiProvider } from './serpapi';
import { SerperProvider } from './serper';
import { TavilyProvider } from './tavily';

// ---------------------------------------------------------------------------
// Search provider abstraction.
//
// Marketplaces such as Myntra, Nykaa, Ajio, Amazon.in and Flipkart do not
// expose public product APIs. Rather than scraping them, Vibe reads their
// PUBLIC search-result listings through a licensed search API that the operator
// configures. Swap providers with two environment variables; add a new one by
// implementing SearchProvider and registering it here.
// ---------------------------------------------------------------------------

export type ProviderId = 'serper' | 'serpapi' | 'tavily' | 'exa';

function build(id: string, key: string): SearchProvider | null {
  switch (id) {
    case 'serper':
      return new SerperProvider(key);
    case 'serpapi':
      return new SerpApiProvider(key);
    case 'tavily':
      return new TavilyProvider(key);
    case 'exa':
      return new ExaProvider(key);
    default:
      return null;
  }
}

let cachedPrimary: SearchProvider | null | undefined;

/** The provider used for marketplace product lookups, or null when unset. */
export function getSearchProvider(): SearchProvider | null {
  if (cachedPrimary !== undefined) return cachedPrimary;
  const productId = config.search.productProvider;
  const productKey = config.search.productApiKey;
  const p = productId && productKey ? build(productId, productKey) : null;
  if (p?.isConfigured()) {
    cachedPrimary = p;
    return p;
  }
  const general = build(config.search.provider, config.search.apiKey);
  cachedPrimary = general?.isConfigured() ? general : null;
  return cachedPrimary;
}

/** Test/dev hook so a fake provider can be injected. */
export function __setSearchProvider(p: SearchProvider | null) {
  cachedPrimary = p;
}

export function __resetSearchProvider() {
  cachedPrimary = undefined;
}

export function listProviders(): { id: ProviderId; configured: boolean }[] {
  const active = getSearchProvider();
  return (['serper', 'serpapi', 'tavily', 'exa'] as ProviderId[]).map((id) => ({
    id,
    configured: active?.id === id,
  }));
}

export function searchProviderName(): string | null {
  return getSearchProvider()?.id ?? null;
}
