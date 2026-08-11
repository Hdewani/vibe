import { cached } from '../cache';
import { config } from '../config';
import type {
  Availability,
  DataOrigin,
  OutfitSlot,
  Product,
  ProductSearchQuery,
  ProductSource,
} from '../types';
import { excerpt, fetchJson, hash, mapPool, nowIso, overlapScore, stripHtml, tokenize, unique } from '../util';
import { brandByHost, brandsFor, D2C_BRANDS, type BrandEntry } from './catalog';
import { inferSlot } from '../normalize/classify';

// ---------------------------------------------------------------------------
// Shopify D2C source adapter.
//
// Reads Shopify's public storefront JSON endpoints. This is real, live,
// first-party merchant data: current price, current compare-at price, current
// per-variant availability, real product URLs and real merchant imagery.
//
// Two endpoints, tried in order per brand:
//   1. /search/suggest.json  — the store's own search. Precise, small payload.
//   2. /products.json        — the store's product feed. Better recall, richer
//                              variant data. Cached per brand and matched locally.
// ---------------------------------------------------------------------------

type ShopifyVariant = {
  id: number;
  title: string;
  option1?: string | null;
  option2?: string | null;
  option3?: string | null;
  price: string | number;
  compare_at_price?: string | number | null;
  available?: boolean;
  sku?: string;
};

type ShopifyImage = { src: string };

type ShopifyProduct = {
  id: number;
  title: string;
  handle: string;
  body_html?: string;
  vendor?: string;
  product_type?: string;
  tags?: string[] | string;
  variants?: ShopifyVariant[];
  images?: ShopifyImage[];
  options?: { name: string; values: string[] }[];
  published_at?: string;
};

type SuggestProduct = {
  title: string;
  handle?: string;
  url?: string;
  price?: string | number;
  compare_at_price?: string | number | null;
  image?: string | null;
  featured_image?: { url?: string } | string | null;
  vendor?: string;
  available?: boolean;
  product_type?: string;
  tags?: string[];
  body?: string;
  variants?: ShopifyVariant[];
};

const CATALOG_TTL = 60 * 30; // 30 min — merchant catalogues change slowly
const SEARCH_TTL = 60 * 10;

function toNumber(v: string | number | null | undefined): number | undefined {
  if (v === null || v === undefined) return undefined;
  if (typeof v === 'number') {
    // suggest.json returns paise/cents for some themes; products.json returns rupees.
    return v > 100000 ? v / 100 : v;
  }
  const cleaned = String(v).replace(/[^\d.]/g, '');
  const n = parseFloat(cleaned);
  return Number.isFinite(n) ? n : undefined;
}

function optionValues(p: ShopifyProduct, names: string[]): string[] {
  const opt = p.options?.find((o) => names.some((n) => o.name.toLowerCase().includes(n)));
  return opt?.values?.filter(Boolean) ?? [];
}

function optionIndexFor(p: ShopifyProduct, names: string[]): 1 | 2 | 3 | null {
  const idx = p.options?.findIndex((o) => names.some((n) => o.name.toLowerCase().includes(n)));
  if (idx === undefined || idx < 0 || idx > 2) return null;
  return (idx + 1) as 1 | 2 | 3;
}

const COLOR_HINTS = ['black','white','ivory','cream','beige','tan','brown','camel','khaki','olive','green','blue','navy','teal','purple','lavender','pink','red','maroon','burgundy','rust','orange','peach','yellow','mustard','grey','gray','charcoal','nude','sage','coral','lilac','wine','mint'];

function inferColors(p: ShopifyProduct): string[] {
  const explicit = optionValues(p, ['color', 'colour', 'shade']);
  if (explicit.length) return unique(explicit.map((c) => c.trim())).slice(0, 12);
  const hay = `${p.title} ${Array.isArray(p.tags) ? p.tags.join(' ') : p.tags ?? ''}`.toLowerCase();
  return unique(COLOR_HINTS.filter((c) => new RegExp(`\\b${c}\\b`).test(hay)));
}

const SIZE_OPTION_NAMES = ['size', 'sizes'];

/**
 * Many Shopify merchants encode fulfilment facts in product tags, e.g.
 * `__delivery-in:5` or `returnable:yes`. Where they do, that is real,
 * first-party merchant data and worth surfacing in the buy-comparison.
 * Where they don't, we return undefined and the UI says "Not published"
 * rather than inventing a delivery promise.
 */
function fulfilmentFromTags(tags: string[]): { deliveryEstimate?: string; returnPolicy?: string } {
  let deliveryEstimate: string | undefined;
  let returnPolicy: string | undefined;

  for (const raw of tags) {
    const tag = raw.toLowerCase().trim();

    const days = tag.match(/^_*delivery[-_ ]?(?:in|days?)[:\-_ ](\d{1,2})$/);
    if (days) deliveryEstimate = `Ships in ~${days[1]} day${days[1] === '1' ? '' : 's'}`;

    if (/^_*(express|next[-_ ]day)[-_ ]?(delivery|shipping)$/.test(tag)) deliveryEstimate = 'Express delivery';
    if (/^_*same[-_ ]day[-_ ]?(delivery|shipping)$/.test(tag)) deliveryEstimate = 'Same-day delivery';

    const returnable = tag.match(/^returnable[:\-_ ](yes|no|true|false)$/);
    if (returnable) {
      returnPolicy = ['yes', 'true'].includes(returnable[1]) ? 'Returns accepted' : 'No returns';
    }
    const window = tag.match(/^_*return[s]?[-_ ]?(?:window|in|within)[:\-_ ](\d{1,2})$/);
    if (window) returnPolicy = `${window[1]}-day returns`;
    if (/^_*(no[-_ ]returns?|final[-_ ]sale|non[-_ ]returnable)$/.test(tag)) returnPolicy = 'No returns';
    if (/^_*free[-_ ]returns?$/.test(tag)) returnPolicy = 'Free returns';
  }

  return { deliveryEstimate, returnPolicy };
}

function normalizeShopifyProduct(p: ShopifyProduct, brand: BrandEntry, origin: DataOrigin): Product | null {
  const variants = p.variants ?? [];
  const prices = variants.map((v) => toNumber(v.price)).filter((n): n is number => n !== undefined && n > 0);
  if (!prices.length) return null;

  const availableVariants = variants.filter((v) => v.available !== false);
  const price = Math.min(...(availableVariants.length ? availableVariants : variants).map((v) => toNumber(v.price) ?? Infinity).filter((n) => Number.isFinite(n)));
  if (!Number.isFinite(price) || price <= 0) return null;

  const compares = variants.map((v) => toNumber(v.compare_at_price)).filter((n): n is number => n !== undefined && n > 0);
  const mrp = compares.length ? Math.max(...compares) : undefined;
  const discountPercent = mrp && mrp > price ? Math.round(((mrp - price) / mrp) * 100) : undefined;

  const sizeIdx = optionIndexFor(p, SIZE_OPTION_NAMES);
  const allSizes = optionValues(p, SIZE_OPTION_NAMES);
  const sizesInStock = sizeIdx
    ? unique(
        availableVariants
          .map((v) => (sizeIdx === 1 ? v.option1 : sizeIdx === 2 ? v.option2 : v.option3))
          .filter((s): s is string => Boolean(s)),
      )
    : undefined;

  const availability: Availability = variants.length
    ? availableVariants.length > 0
      ? 'in_stock'
      : 'out_of_stock'
    : 'unknown';

  const tags = Array.isArray(p.tags) ? p.tags : typeof p.tags === 'string' ? p.tags.split(',').map((t) => t.trim()) : [];
  const images = unique((p.images ?? []).map((i) => i.src).filter(Boolean)).slice(0, 6);
  const description = excerpt(stripHtml(p.body_html), 300);
  const fulfilment = fulfilmentFromTags(tags);

  return {
    id: `shopify_d2c:${brand.id}:${p.id}`,
    source: 'shopify_d2c',
    sourceLabel: brand.label,
    sourceProductId: String(p.id),
    title: p.title.trim(),
    brand: (p.vendor && p.vendor.trim()) || brand.label,
    images,
    price: Math.round(price),
    mrp: mrp ? Math.round(mrp) : undefined,
    discountPercent,
    currency: 'INR',
    productUrl: `https://${brand.host}/products/${p.handle}`,
    category: p.product_type || undefined,
    slot: inferSlot(`${p.title} ${p.product_type ?? ''} ${tags.join(' ')}`),
    colors: inferColors(p),
    sizes: allSizes.length ? allSizes : undefined,
    sizesInStock: sizesInStock?.length ? sizesInStock : undefined,
    availability,
    description: description || undefined,
    tags: tags.slice(0, 25),
    shippingInfo: undefined,
    deliveryEstimate: fulfilment.deliveryEstimate,
    returnPolicy: fulfilment.returnPolicy,
    lastCheckedAt: nowIso(),
    dataOrigin: origin,
    listing: 'ORGANIC',
  };
}

function normalizeSuggestProduct(p: SuggestProduct, brand: BrandEntry): Product | null {
  const price = toNumber(p.price);
  if (!price || price <= 0) return null;
  const mrp = toNumber(p.compare_at_price ?? undefined);
  const handle = p.handle ?? (p.url ? p.url.split('/products/')[1]?.split('?')[0] : undefined);
  if (!handle) return null;
  const image =
    typeof p.featured_image === 'string'
      ? p.featured_image
      : p.featured_image?.url ?? (typeof p.image === 'string' ? p.image : undefined);

  const tags = Array.isArray(p.tags) ? p.tags : [];
  return {
    id: `shopify_d2c:${brand.id}:${handle}`,
    source: 'shopify_d2c',
    sourceLabel: brand.label,
    sourceProductId: handle,
    title: p.title.trim(),
    brand: (p.vendor && p.vendor.trim()) || brand.label,
    images: image ? [image.startsWith('//') ? `https:${image}` : image] : [],
    price: Math.round(price),
    mrp: mrp && mrp > price ? Math.round(mrp) : undefined,
    discountPercent: mrp && mrp > price ? Math.round(((mrp - price) / mrp) * 100) : undefined,
    currency: 'INR',
    productUrl: `https://${brand.host}/products/${handle}`,
    category: p.product_type || undefined,
    slot: inferSlot(`${p.title} ${p.product_type ?? ''} ${tags.join(' ')}`),
    availability: p.available === false ? 'out_of_stock' : p.available === true ? 'in_stock' : 'unknown',
    description: p.body ? excerpt(stripHtml(p.body), 240) : undefined,
    tags: tags.slice(0, 25),
    lastCheckedAt: nowIso(),
    dataOrigin: 'merchant_api',
    listing: 'ORGANIC',
  };
}

// --- Endpoint access -------------------------------------------------------

async function fetchSuggest(brand: BrandEntry, term: string, limit: number): Promise<Product[]> {
  const url =
    `https://${brand.host}/search/suggest.json` +
    `?q=${encodeURIComponent(term)}` +
    `&resources[type]=product&resources[limit]=${Math.min(10, limit)}` +
    `&resources[options][unavailable_products]=last`;
  const data = await fetchJson<{ resources?: { results?: { products?: SuggestProduct[] } } }>(url, {
    timeoutMs: Math.min(config.sourceTimeoutMs, 7000),
  });
  const products = data?.resources?.results?.products ?? [];
  return products.map((p) => normalizeSuggestProduct(p, brand)).filter((p): p is Product => p !== null);
}

async function fetchCatalogPage(brand: BrandEntry, page: number): Promise<ShopifyProduct[]> {
  const url = `https://${brand.host}/products.json?limit=250&page=${page}`;
  const data = await fetchJson<{ products?: ShopifyProduct[] }>(url, {
    timeoutMs: Math.min(config.sourceTimeoutMs, 8000),
  });
  return data?.products ?? [];
}

/** Full (bounded) catalogue for a brand, cached so one search hits it once. */
async function getCatalog(brand: BrandEntry, pages = 2): Promise<Product[]> {
  return cached(`shopify:catalog:${brand.id}:${pages}`, CATALOG_TTL, async () => {
    const results: Product[] = [];
    for (let page = 1; page <= pages; page++) {
      const raw = await fetchCatalogPage(brand, page);
      if (!raw.length) break;
      for (const p of raw) {
        const n = normalizeShopifyProduct(p, brand, 'merchant_api');
        if (n) results.push(n);
      }
      if (raw.length < 250) break;
    }
    return results;
  });
}

/** Local relevance match over a cached catalogue. */
function matchCatalog(products: Product[], query: ProductSearchQuery): Product[] {
  const qTokens = tokenize(query.text);
  if (!qTokens.length) return [];
  const scored = products
    .map((p) => {
      const doc = tokenize(`${p.title} ${p.category ?? ''} ${(p.tags ?? []).join(' ')}`);
      let score = overlapScore(qTokens, doc);
      if (query.slot && p.slot === query.slot) score += 0.25;
      else if (query.slot && p.slot && p.slot !== query.slot) score -= 0.2;
      return { p, score };
    })
    .filter((x) => x.score >= 0.34)
    .sort((a, b) => b.score - a.score);
  return scored.slice(0, query.limit).map((x) => ({ ...x.p, lastCheckedAt: nowIso() }));
}

// --- Adapter ----------------------------------------------------------------

export class ShopifyD2CSource implements ProductSource {
  readonly id = 'shopify_d2c';
  readonly label = 'Indian D2C brands';
  readonly origin: DataOrigin = 'merchant_api';

  /** Brands whose endpoints failed this process — skipped for a cool-off period. */
  private static failures = new Map<string, number>();
  private static readonly COOL_OFF_MS = 5 * 60 * 1000;

  isConfigured(): boolean {
    return D2C_BRANDS.length > 0;
  }

  private healthyBrands(entries: BrandEntry[]): BrandEntry[] {
    const now = Date.now();
    return entries.filter((b) => {
      const failedAt = ShopifyD2CSource.failures.get(b.id);
      return !failedAt || now - failedAt > ShopifyD2CSource.COOL_OFF_MS;
    });
  }

  async search(query: ProductSearchQuery): Promise<Product[]> {
    const candidates = this.healthyBrands(
      brandsFor({ slot: query.slot, gender: query.gender, limit: query.domain === 'beauty' ? 8 : 10 }),
    );
    if (!candidates.length) return [];

    const settled = await mapPool(candidates, config.maxConcurrency, async (brand) => {
      const key = `shopify:q:${brand.id}:${hash(query.text)}:${query.limit}`;
      return cached(key, SEARCH_TTL, async () => {
        // 1. The store's own search endpoint.
        try {
          const hits = await fetchSuggest(brand, query.text, query.limit);
          if (hits.length >= 2) return hits;
        } catch {
          /* fall through to the product feed */
        }
        // 2. The store's product feed, matched locally.
        try {
          const catalog = await getCatalog(brand);
          return matchCatalog(catalog, query);
        } catch (e) {
          ShopifyD2CSource.failures.set(brand.id, Date.now());
          throw e;
        }
      });
    });

    const out: Product[] = [];
    settled.forEach((r) => {
      if (r.status === 'fulfilled') out.push(...r.value);
    });
    return out;
  }

  async getProduct(url: string): Promise<Product | null> {
    let parsed: URL;
    try {
      parsed = new URL(url);
    } catch {
      return null;
    }
    const brand = brandByHost(parsed.host);
    if (!brand) return null;
    const handle = parsed.pathname.split('/products/')[1]?.split('/')[0];
    if (!handle) return null;
    try {
      const data = await fetchJson<{ product?: ShopifyProduct }>(`https://${brand.host}/products/${handle}.json`, {
        timeoutMs: 7000,
      });
      return data.product ? normalizeShopifyProduct(data.product, brand, 'merchant_api') : null;
    } catch {
      return null;
    }
  }

  /** Live re-check used by wishlist price alerts. */
  async getAvailability(productId: string): Promise<Availability> {
    const [, brandId, handle] = productId.split(':');
    const brand = D2C_BRANDS.find((b) => b.id === brandId);
    if (!brand || !handle) return 'unknown';
    const p = await this.getProduct(`https://${brand.host}/products/${handle}`);
    return p?.availability ?? 'unknown';
  }
}

/** Exported for the source health check script and admin dashboard. */
export async function probeBrand(brand: BrandEntry): Promise<{
  brand: BrandEntry;
  suggest: boolean;
  feed: boolean;
  sampleTitle?: string;
  samplePrice?: number;
  error?: string;
}> {
  let suggest = false;
  let feed = false;
  let sampleTitle: string | undefined;
  let samplePrice: number | undefined;
  let error: string | undefined;
  const term = brand.slots.includes('beauty') ? 'serum' : brand.slots.includes('gadget') ? 'earbuds' : brand.slots.includes('bag') ? 'bag' : 'shirt';
  try {
    const hits = await fetchSuggest(brand, term, 3);
    suggest = hits.length > 0;
    if (hits[0]) {
      sampleTitle = hits[0].title;
      samplePrice = hits[0].price;
    }
  } catch (e) {
    error = (e as Error).message;
  }
  try {
    const raw = await fetchCatalogPage(brand, 1);
    feed = raw.length > 0;
    if (!sampleTitle && raw[0]) {
      const n = normalizeShopifyProduct(raw[0], brand, 'merchant_api');
      sampleTitle = n?.title;
      samplePrice = n?.price;
    }
  } catch (e) {
    if (!suggest) error = (e as Error).message;
  }
  return { brand, suggest, feed, sampleTitle, samplePrice, error };
}

export const __test = { normalizeShopifyProduct, normalizeSuggestProduct, matchCatalog, toNumber, fulfilmentFromTags };
