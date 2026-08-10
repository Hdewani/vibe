import type { SearchFilters, SearchHit, SearchProvider } from '../../types';
import { hostOf, num, parsePrice, priceFromSnippet } from './parse';

type SerperShoppingItem = {
  title?: string;
  source?: string;
  link?: string;
  price?: string;
  delivery?: string;
  imageUrl?: string;
  rating?: number;
  ratingCount?: number;
  offers?: string;
  productId?: string;
};

type SerperOrganicItem = {
  title?: string;
  link?: string;
  snippet?: string;
  imageUrl?: string;
};

/**
 * Serper.dev — Google Shopping + Google Search results.
 * Recommended default: it returns structured shopping results for India
 * (`gl=in`) including price, seller and rating.
 */
export class SerperProvider implements SearchProvider {
  readonly id = 'serper';
  constructor(private readonly apiKey: string) {}

  isConfigured(): boolean {
    return Boolean(this.apiKey);
  }

  private async post<T>(path: string, body: Record<string, unknown>): Promise<T> {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 9000);
    try {
      const res = await fetch(`https://google.serper.dev/${path}`, {
        method: 'POST',
        signal: ctrl.signal,
        headers: { 'X-API-KEY': this.apiKey, 'Content-Type': 'application/json' },
        body: JSON.stringify({ gl: 'in', hl: 'en', ...body }),
      });
      if (!res.ok) throw new Error(`serper ${path} HTTP ${res.status}`);
      return (await res.json()) as T;
    } finally {
      clearTimeout(timer);
    }
  }

  async searchProducts(query: string, filters: SearchFilters = {}): Promise<SearchHit[]> {
    const q = filters.site ? `${query} site:${filters.site}` : query;
    const data = await this.post<{ shopping?: SerperShoppingItem[] }>('shopping', {
      q,
      num: Math.min(filters.limit ?? 20, 40),
    });
    const items = data.shopping ?? [];
    return items
      .filter((i) => i.title && i.link)
      .map((i) => {
        const { price, currency } = parsePrice(i.price);
        return {
          title: i.title!,
          url: i.link!,
          imageUrl: i.imageUrl,
          price,
          currency: currency ?? 'INR',
          rating: num(i.rating),
          reviewCount: num(i.ratingCount),
          seller: i.source ?? hostOf(i.link!),
          availability: i.delivery,
          raw: i,
        } satisfies SearchHit;
      })
      .filter((h) => (filters.site ? hostOf(h.url).includes(filters.site.replace(/^www\./, '')) || (h.seller ?? '').toLowerCase().includes(filters.site.split('.')[0]) : true));
  }

  async searchWeb(query: string, filters: SearchFilters = {}): Promise<SearchHit[]> {
    const q = filters.site ? `${query} site:${filters.site}` : query;
    const data = await this.post<{ organic?: SerperOrganicItem[] }>('search', {
      q,
      num: Math.min(filters.limit ?? 20, 30),
    });
    return (data.organic ?? [])
      .filter((i) => i.title && i.link)
      .map((i) => {
        const { price, mrp } = priceFromSnippet(i.snippet);
        return {
          title: i.title!,
          url: i.link!,
          snippet: i.snippet,
          imageUrl: i.imageUrl,
          price,
          originalPrice: mrp,
          currency: price ? 'INR' : undefined,
          seller: hostOf(i.link!),
          raw: i,
        } satisfies SearchHit;
      });
  }
}
