import { cached } from '../cache';
import { config } from '../config';
import { getSearchProvider } from '../search/providers';
import { hostOf } from '../search/providers/parse';
import { inferSlot } from '../normalize/classify';
import type { DataOrigin, Product, ProductSearchQuery, ProductSource, SearchHit } from '../types';
import { excerpt, hash, nowIso, unique } from '../util';

// ---------------------------------------------------------------------------
// Marketplace source adapters.
//
// Myntra, Nykaa, Ajio, Amazon.in, Flipkart and Tata CLiQ publish no open
// product API. Vibe does NOT scrape them. Instead each adapter reads that
// merchant's PUBLIC listings through the licensed search API the operator
// configures (Serper / SerpAPI / Tavily / Exa).
//
// Consequences, enforced in code below:
//   • With no search provider configured, these sources report
//     `not_configured` and contribute zero products. They never fake results.
//   • A hit with no readable price is dropped — Vibe never invents a price.
//   • Availability is 'unknown', because a search index cannot confirm live
//     stock. The UI renders "Availability may have changed" for these.
// ---------------------------------------------------------------------------

export type MarketplaceSpec = {
  id: string;
  label: string;
  host: string;
  /** Extra domains that also belong to this merchant. */
  altHosts?: string[];
  affiliate?: (url: string) => string;
  requiresNote: string;
};

function amazonAffiliate(url: string): string {
  const tag = config.affiliate.amazonTag;
  if (!tag) return url;
  try {
    const u = new URL(url);
    u.searchParams.set('tag', tag);
    return u.toString();
  } catch {
    return url;
  }
}

export const MARKETPLACES: MarketplaceSpec[] = [
  { id: 'myntra', label: 'Myntra', host: 'myntra.com', requiresNote: 'Read through a licensed search API — Myntra has no public product API.' },
  { id: 'nykaa', label: 'Nykaa', host: 'nykaa.com', requiresNote: 'Read through a licensed search API — Nykaa has no public product API.' },
  { id: 'nykaa_fashion', label: 'Nykaa Fashion', host: 'nykaafashion.com', requiresNote: 'Read through a licensed search API — Nykaa Fashion has no public product API.' },
  { id: 'ajio', label: 'Ajio', host: 'ajio.com', requiresNote: 'Read through a licensed search API — Ajio has no public product API.' },
  { id: 'amazon_in', label: 'Amazon.in', host: 'amazon.in', altHosts: ['www.amazon.in'], affiliate: amazonAffiliate, requiresNote: 'Read through a licensed search API. For richer data, configure the Amazon Product Advertising API.' },
  { id: 'tatacliq', label: 'Tata CLiQ', host: 'tatacliq.com', requiresNote: 'Read through a licensed search API — Tata CLiQ requires affiliate network access.' },
  { id: 'flipkart', label: 'Flipkart', host: 'flipkart.com', requiresNote: 'Read through a licensed search API — Flipkart requires affiliate API credentials.' },
  { id: 'souledstore', label: 'The Souled Store', host: 'thesouledstore.com', requiresNote: 'Custom storefront with no public feed — read through a licensed search API.' },
  { id: 'bewakoof', label: 'Bewakoof', host: 'bewakoof.com', requiresNote: 'Custom storefront with no public feed — read through a licensed search API.' },
];

const BRAND_FROM_TITLE = /^([A-Z][A-Za-z&.']*(?:\s[A-Z][A-Za-z&.']*){0,2})\s/;

function guessBrand(title: string, seller?: string): string | undefined {
  const m = title.match(BRAND_FROM_TITLE);
  if (m && m[1].length <= 26) return m[1].trim();
  return seller;
}

function hitToProduct(hit: SearchHit, spec: MarketplaceSpec, query: ProductSearchQuery): Product | null {
  // Hard rule: no price, no product. We never display a guessed number.
  if (!hit.price || hit.price <= 0) return null;
  if (!hit.url) return null;

  const mrp = hit.originalPrice && hit.originalPrice > hit.price ? hit.originalPrice : undefined;
  const url = hit.url;

  return {
    id: `${spec.id}:${hash(url)}`,
    source: spec.id,
    sourceLabel: spec.label,
    sourceProductId: undefined,
    title: hit.title.trim(),
    brand: guessBrand(hit.title, hit.seller),
    images: hit.imageUrl ? [hit.imageUrl] : [],
    price: Math.round(hit.price),
    mrp: mrp ? Math.round(mrp) : undefined,
    discountPercent: mrp ? Math.round(((mrp - hit.price) / mrp) * 100) : undefined,
    currency: hit.currency ?? query.currency,
    productUrl: url,
    affiliateUrl: spec.affiliate ? spec.affiliate(url) : undefined,
    category: undefined,
    slot: inferSlot(hit.title),
    rating: hit.rating,
    reviewCount: hit.reviewCount,
    // A search index cannot confirm live stock. Say so rather than guess.
    availability: 'unknown',
    shippingInfo: hit.availability,
    // Shopping providers sometimes return a delivery string ("Free delivery by
    // Tue, 12 Aug"). We pass it through verbatim when present and leave it
    // undefined otherwise — the comparison table then shows "Not published".
    deliveryEstimate: hit.availability && /deliver|shipping|days?|by\s/i.test(hit.availability) ? hit.availability : undefined,
    description: hit.snippet ? excerpt(hit.snippet, 220) : undefined,
    lastCheckedAt: nowIso(),
    dataOrigin: 'search_api',
    listing: 'ORGANIC',
  };
}

export class MarketplaceSource implements ProductSource {
  readonly id: string;
  readonly label: string;
  readonly origin: DataOrigin = 'search_api';

  constructor(private readonly spec: MarketplaceSpec) {
    this.id = spec.id;
    this.label = spec.label;
  }

  isConfigured(): boolean {
    return Boolean(getSearchProvider());
  }

  unavailableReason(): string | undefined {
    if (this.isConfigured()) return undefined;
    return `No search provider configured. ${this.spec.requiresNote} Set SEARCH_PROVIDER and SEARCH_API_KEY to enable.`;
  }

  async search(query: ProductSearchQuery): Promise<Product[]> {
    const provider = getSearchProvider();
    if (!provider) return [];

    const key = `mkt:${this.spec.id}:${provider.id}:${hash(query.text)}:${query.limit}`;
    return cached(key, config.cacheTtlSeconds, async () => {
      const filters = { site: this.spec.host, country: 'in', limit: query.limit };
      let hits: SearchHit[] = [];

      // Fallback chain: shopping results → generic web results.
      try {
        hits = await provider.searchProducts(query.text, filters);
      } catch {
        hits = [];
      }
      if (!hits.length && provider.searchWeb) {
        try {
          hits = await provider.searchWeb(query.text, filters);
        } catch {
          hits = [];
        }
      }

      const hostsAllowed = [this.spec.host, ...(this.spec.altHosts ?? [])].map((h) => h.replace(/^www\./, ''));
      const products = hits
        .filter((h) => {
          const host = hostOf(h.url);
          return hostsAllowed.some((allowed) => host === allowed || host.endsWith(`.${allowed}`));
        })
        .map((h) => hitToProduct(h, this.spec, query))
        .filter((p): p is Product => p !== null);

      // Respect the price ceiling at the source so downstream stages see less noise.
      const capped = query.maxPrice ? products.filter((p) => p.price <= query.maxPrice! * 1.35) : products;
      return unique(capped.map((p) => p.id))
        .map((id) => capped.find((p) => p.id === id)!)
        .slice(0, query.limit);
    });
  }
}

export function marketplaceSources(): MarketplaceSource[] {
  return MARKETPLACES.map((m) => new MarketplaceSource(m));
}

export const __test = { hitToProduct, guessBrand };
