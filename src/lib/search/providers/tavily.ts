import type { SearchFilters, SearchHit, SearchProvider } from '../../types';
import { hostOf, priceFromSnippet } from './parse';

/**
 * Tavily — general web search. It has no shopping vertical, so hits only
 * become products when a price can actually be read from the page snippet.
 * Everything else is discarded rather than shown with a guessed price.
 */
export class TavilyProvider implements SearchProvider {
  readonly id = 'tavily';
  constructor(private readonly apiKey: string) {}

  isConfigured(): boolean {
    return Boolean(this.apiKey);
  }

  private async run(query: string, filters: SearchFilters): Promise<SearchHit[]> {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 10000);
    try {
      const res = await fetch('https://api.tavily.com/search', {
        method: 'POST',
        signal: ctrl.signal,
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${this.apiKey}` },
        body: JSON.stringify({
          query,
          max_results: Math.min(filters.limit ?? 15, 20),
          search_depth: 'basic',
          include_answer: false,
          ...(filters.site ? { include_domains: [filters.site] } : {}),
        }),
      });
      if (!res.ok) throw new Error(`tavily HTTP ${res.status}`);
      const data = (await res.json()) as { results?: { title?: string; url?: string; content?: string }[] };
      return (data.results ?? [])
        .filter((r) => r.title && r.url)
        .map((r) => {
          const { price, mrp } = priceFromSnippet(r.content);
          return {
            title: r.title!,
            url: r.url!,
            snippet: r.content,
            price,
            originalPrice: mrp,
            currency: price ? 'INR' : undefined,
            seller: hostOf(r.url!),
            raw: r,
          } satisfies SearchHit;
        });
    } finally {
      clearTimeout(timer);
    }
  }

  searchProducts(query: string, filters: SearchFilters = {}): Promise<SearchHit[]> {
    return this.run(query, filters);
  }

  searchWeb(query: string, filters: SearchFilters = {}): Promise<SearchHit[]> {
    return this.run(query, filters);
  }
}
