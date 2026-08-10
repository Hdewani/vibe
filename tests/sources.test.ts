import { afterEach, describe, expect, it } from 'vitest';
import { MarketplaceSource, MARKETPLACES } from '../src/lib/sources/marketplace';
import { __resetSearchProvider, __setSearchProvider } from '../src/lib/search/providers';
import { brandsFor, D2C_BRANDS, UNSUPPORTED_DIRECT_SOURCES } from '../src/lib/sources/catalog';
import { __clearCache } from '../src/lib/cache';
import type { SearchHit, SearchProvider } from '../src/lib/types';

class FakeProvider implements SearchProvider {
  readonly id = 'serper';
  constructor(private readonly hits: SearchHit[], private readonly fail = false) {}
  isConfigured() {
    return true;
  }
  async searchProducts(): Promise<SearchHit[]> {
    if (this.fail) throw new Error('provider down');
    return this.hits;
  }
  async searchWeb(): Promise<SearchHit[]> {
    return this.hits;
  }
}

const query = { text: 'women puffer jacket', currency: 'INR', domain: 'fashion' as const, limit: 10, slot: 'outerwear' as const };

afterEach(() => {
  __resetSearchProvider();
  __clearCache();
});

describe('marketplace sources without a search provider', () => {
  it('report themselves as not configured and return nothing', async () => {
    __setSearchProvider(null);
    const myntra = new MarketplaceSource(MARKETPLACES[0]);
    expect(myntra.isConfigured()).toBe(false);
    expect(myntra.unavailableReason()).toContain('SEARCH_PROVIDER');
    expect(await myntra.search(query)).toHaveLength(0);
  });
});

describe('marketplace sources with a search provider', () => {
  it('normalise real hits and keep only the merchant’s own domain', async () => {
    __setSearchProvider(
      new FakeProvider([
        { title: 'Roadster Women Puffer Jacket', url: 'https://www.myntra.com/jackets/roadster/x/123/buy', price: 1799, originalPrice: 3999, currency: 'INR', imageUrl: 'https://assets.myntassets.com/x.jpg', rating: 4.1, reviewCount: 240 },
        { title: 'Some Other Jacket', url: 'https://example.com/jacket', price: 999, currency: 'INR' },
      ]),
    );
    const products = await new MarketplaceSource(MARKETPLACES[0]).search(query);
    expect(products).toHaveLength(1);
    expect(products[0].sourceLabel).toBe('Myntra');
    expect(products[0].price).toBe(1799);
    expect(products[0].discountPercent).toBe(55);
    expect(products[0].availability).toBe('unknown');
  });

  it('drop hits with no price rather than showing a guess', async () => {
    __setSearchProvider(new FakeProvider([{ title: 'Mystery Jacket', url: 'https://www.myntra.com/x/1/buy' }]));
    expect(await new MarketplaceSource(MARKETPLACES[0]).search(query)).toHaveLength(0);
  });

  it('fall back to web search when shopping search fails', async () => {
    class HalfBroken extends FakeProvider {
      async searchProducts(): Promise<SearchHit[]> {
        throw new Error('shopping vertical unavailable');
      }
    }
    __setSearchProvider(new HalfBroken([{ title: 'Nykaa Serum', url: 'https://www.nykaa.com/p/1', price: 599, currency: 'INR' }]));
    const nykaa = new MarketplaceSource(MARKETPLACES[1]);
    const products = await nykaa.search({ ...query, text: 'niacinamide serum' });
    expect(products).toHaveLength(1);
    expect(products[0].sourceLabel).toBe('Nykaa');
  });

  it('returns empty rather than throwing when the provider is completely down', async () => {
    class Dead extends FakeProvider {
      async searchProducts(): Promise<SearchHit[]> {
        throw new Error('down');
      }
      async searchWeb(): Promise<SearchHit[]> {
        throw new Error('down');
      }
    }
    __setSearchProvider(new Dead([]));
    await expect(new MarketplaceSource(MARKETPLACES[0]).search(query)).resolves.toHaveLength(0);
  });

  it('appends an affiliate tag only when one is configured', async () => {
    __setSearchProvider(new FakeProvider([{ title: 'Jacket', url: 'https://www.amazon.in/dp/B0TEST', price: 1299, currency: 'INR' }]));
    const amazonSpec = MARKETPLACES.find((m) => m.id === 'amazon_in')!;

    const withoutTag = await new MarketplaceSource(amazonSpec).search(query);
    expect(withoutTag[0].affiliateUrl).toBe(withoutTag[0].productUrl);

    process.env.AFFILIATE_AMAZON_TAG = 'vibe-21';
    __clearCache();
    const withTag = await new MarketplaceSource(amazonSpec).search(query);
    expect(withTag[0].affiliateUrl).toContain('tag=vibe-21');
    delete process.env.AFFILIATE_AMAZON_TAG;
  });
});

describe('D2C brand registry', () => {
  it('only contains https storefront hosts', () => {
    for (const b of D2C_BRANDS) {
      expect(b.host).toMatch(/^[a-z0-9.-]+\.[a-z]{2,}$/i);
      expect(b.slots.length).toBeGreaterThan(0);
      expect(b.genders.length).toBeGreaterThan(0);
    }
  });

  it('picks brands that actually sell the requested category', () => {
    const beauty = brandsFor({ slot: 'beauty', limit: 6 });
    expect(beauty.length).toBeGreaterThan(2);
    expect(beauty.every((b) => b.slots.includes('beauty'))).toBe(true);

    const womensBottoms = brandsFor({ slot: 'bottom', gender: 'women', limit: 6 });
    expect(womensBottoms.every((b) => b.genders.includes('women') || b.genders.includes('unisex'))).toBe(true);
  });

  it('documents merchants that cannot supply live data directly', () => {
    expect(UNSUPPORTED_DIRECT_SOURCES.length).toBeGreaterThan(4);
    expect(UNSUPPORTED_DIRECT_SOURCES.every((s) => s.reason.length > 20)).toBe(true);
  });
});
