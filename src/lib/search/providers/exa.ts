import type { SearchFilters, SearchHit, SearchProvider } from '../../types';
import { hostOf, priceFromSnippet } from './parse';

/**
 * Exa — neural web search. Like Tavily it has no shopping vertical, so a hit
 * only becomes a product when a price is actually present in the returned text.
 */
export class ExaProvider implements SearchProvider {
  readonly id = 'exa';
  constructor(private readonly apiKey: string) {}

  isConfigured(): boolean {
    return Boolean(this.apiKey);
  }

  private async run(query: string, filters: SearchFilters): Promise<SearchHit[]> {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 10000);
    try {
      const res = await fetch('https://api.exa.ai/search', {
        method: 'POST',
        signal: ctrl.signal,
        headers: { 'Content-Type': 'application/json', 'x-api-key': this.apiKey },
        body: JSON.stringify({
          query,
          numResults: Math.min(filters.limit ?? 15, 25),
          type: 'auto',
          contents: { text: { maxCharacters: 600 } },
          ...(filters.site ? { includeDomains: [filters.site] } : {}),
        }),
      });
      if (!res.ok) throw new Error(`exa HTTP ${res.status}`);
      const data = (await res.json()) as {
        results?: { title?: string; url?: string; text?: string; image?: string }[];
      };
      return (data.results ?? [])
        .filter((r) => r.title && r.url)
        .map((r) => {
          const { price, mrp } = priceFromSnippet(r.text);
          return {
            title: r.title!,
            url: r.url!,
            snippet: r.text?.slice(0, 300),
            imageUrl: r.image,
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
