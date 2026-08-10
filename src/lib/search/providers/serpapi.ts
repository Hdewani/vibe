import type { SearchFilters, SearchHit, SearchProvider } from '../../types';
import { hostOf, num, parsePrice, priceFromSnippet } from './parse';

type SerpApiShopping = {
  title?: string;
  link?: string;
  product_link?: string;
  source?: string;
  price?: string;
  extracted_price?: number;
  old_price?: string;
  thumbnail?: string;
  rating?: number;
  reviews?: number;
  delivery?: string;
};

/** SerpAPI — Google Shopping (engine=google_shopping) and Google web search. */
export class SerpApiProvider implements SearchProvider {
  readonly id = 'serpapi';
  constructor(private readonly apiKey: string) {}

  isConfigured(): boolean {
    return Boolean(this.apiKey);
  }

  private async get<T>(params: Record<string, string>): Promise<T> {
    const url = new URL('https://serpapi.com/search.json');
    Object.entries({ gl: 'in', hl: 'en', api_key: this.apiKey, ...params }).forEach(([k, v]) => url.searchParams.set(k, v));
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 10000);
    try {
      const res = await fetch(url.toString(), { signal: ctrl.signal });
      if (!res.ok) throw new Error(`serpapi HTTP ${res.status}`);
      return (await res.json()) as T;
    } finally {
      clearTimeout(timer);
    }
  }

  async searchProducts(query: string, filters: SearchFilters = {}): Promise<SearchHit[]> {
    const q = filters.site ? `${query} site:${filters.site}` : query;
    const data = await this.get<{ shopping_results?: SerpApiShopping[] }>({ engine: 'google_shopping', q });
    return (data.shopping_results ?? [])
      .filter((i) => i.title && (i.product_link || i.link))
      .map((i) => {
        const parsed = parsePrice(i.extracted_price ?? i.price);
        const old = parsePrice(i.old_price);
        return {
          title: i.title!,
          url: (i.product_link || i.link)!,
          imageUrl: i.thumbnail,
          price: parsed.price,
          originalPrice: old.price,
          currency: parsed.currency ?? 'INR',
          rating: num(i.rating),
          reviewCount: num(i.reviews),
          seller: i.source ?? hostOf((i.product_link || i.link)!),
          availability: i.delivery,
          raw: i,
        } satisfies SearchHit;
      });
  }

  async searchWeb(query: string, filters: SearchFilters = {}): Promise<SearchHit[]> {
    const q = filters.site ? `${query} site:${filters.site}` : query;
    const data = await this.get<{ organic_results?: { title?: string; link?: string; snippet?: string }[] }>({ engine: 'google', q });
    return (data.organic_results ?? [])
      .filter((i) => i.title && i.link)
      .map((i) => {
        const { price, mrp } = priceFromSnippet(i.snippet);
        return {
          title: i.title!,
          url: i.link!,
          snippet: i.snippet,
          price,
          originalPrice: mrp,
          currency: price ? 'INR' : undefined,
          seller: hostOf(i.link!),
          raw: i,
        } satisfies SearchHit;
      });
  }
}
