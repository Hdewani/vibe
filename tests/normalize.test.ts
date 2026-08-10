import { describe, expect, it } from 'vitest';
import { __test as shopifyTest } from '../src/lib/sources/shopify';
import { __test as marketTest, MARKETPLACES } from '../src/lib/sources/marketplace';
import { inferSlot } from '../src/lib/normalize/classify';
import { applyHardFilters, dedupeProducts, productKey } from '../src/lib/normalize/dedupe';
import { parsePrice, priceFromSnippet } from '../src/lib/search/providers/parse';
import { makeProduct } from './helpers';
import type { BrandEntry } from '../src/lib/sources/catalog';

const BRAND: BrandEntry = { id: 'testbrand', label: 'Test Brand', host: 'testbrand.example', genders: ['women'], slots: ['top'] };

const SHOPIFY_RAW = {
  id: 123,
  title: 'Ribbed Knit Sweater',
  handle: 'ribbed-knit-sweater',
  body_html: '<p><strong>Fabric:</strong> 100% wool</p><script>bad()</script>',
  vendor: 'Test Brand',
  product_type: 'Sweaters',
  tags: ['knit', 'winter'],
  options: [{ name: 'Size', position: 1, values: ['S', 'M', 'L'] }],
  images: [{ src: 'https://cdn.example.com/a.jpg' }, { src: 'https://cdn.example.com/b.jpg' }],
  variants: [
    { id: 1, title: 'S', option1: 'S', price: '1299.00', compare_at_price: '1999.00', available: true },
    { id: 2, title: 'M', option1: 'M', price: '1299.00', compare_at_price: '1999.00', available: true },
    { id: 3, title: 'L', option1: 'L', price: '1299.00', compare_at_price: '1999.00', available: false },
  ],
};

describe('Shopify normalisation', () => {
  const p = shopifyTest.normalizeShopifyProduct(SHOPIFY_RAW, BRAND, 'merchant_api')!;

  it('maps to the canonical Product schema', () => {
    expect(p.title).toBe('Ribbed Knit Sweater');
    expect(p.price).toBe(1299);
    expect(p.mrp).toBe(1999);
    expect(p.discountPercent).toBe(35);
    expect(p.currency).toBe('INR');
    expect(p.productUrl).toBe('https://testbrand.example/products/ribbed-knit-sweater');
    expect(p.images).toHaveLength(2);
    expect(p.dataOrigin).toBe('merchant_api');
    expect(p.listing).toBe('ORGANIC');
    expect(Date.parse(p.lastCheckedAt)).toBeGreaterThan(0);
  });

  it('records per-size availability from the merchant, not a guess', () => {
    expect(p.sizes).toEqual(['S', 'M', 'L']);
    expect(p.sizesInStock).toEqual(['S', 'M']);
    expect(p.availability).toBe('in_stock');
  });

  it('marks everything out of stock when no variant is available', () => {
    const raw = { ...SHOPIFY_RAW, variants: SHOPIFY_RAW.variants.map((v) => ({ ...v, available: false })) };
    expect(shopifyTest.normalizeShopifyProduct(raw, BRAND, 'merchant_api')!.availability).toBe('out_of_stock');
  });

  it('strips scripts and truncates the merchant description', () => {
    expect(p.description).not.toContain('script');
    expect(p.description).toContain('Fabric');
    expect((p.description ?? '').length).toBeLessThanOrEqual(310);
  });

  it('rejects products with no usable price rather than inventing one', () => {
    const raw = { ...SHOPIFY_RAW, variants: [{ id: 9, title: 'S', price: '0', available: true }] };
    expect(shopifyTest.normalizeShopifyProduct(raw, BRAND, 'merchant_api')).toBeNull();
  });
});

describe('marketplace normalisation', () => {
  const spec = MARKETPLACES[0];
  const query = { text: 'women jacket', currency: 'INR', domain: 'fashion' as const, limit: 10 };

  it('drops hits with no readable price — never fabricates one', () => {
    const p = marketTest.hitToProduct({ title: 'Some Jacket', url: 'https://myntra.com/x' }, spec, query);
    expect(p).toBeNull();
  });

  it('never claims stock for search-index results', () => {
    const p = marketTest.hitToProduct(
      { title: 'Roadster Women Jacket', url: 'https://myntra.com/x', price: 1499, currency: 'INR' },
      spec,
      query,
    )!;
    expect(p.availability).toBe('unknown');
    expect(p.dataOrigin).toBe('search_api');
  });
});

describe('price parsing', () => {
  it('reads Indian price formats', () => {
    expect(parsePrice('₹1,299').price).toBe(1299);
    expect(parsePrice('Rs. 899.00').price).toBe(899);
    expect(parsePrice(2499).price).toBe(2499);
    expect(parsePrice('out of stock').price).toBeUndefined();
  });

  it('extracts current and MRP prices from a snippet', () => {
    const { price, mrp } = priceFromSnippet('Buy now at ₹1,299 (MRP ₹2,499) with free delivery');
    expect(price).toBe(1299);
    expect(mrp).toBe(2499);
  });
});

describe('slot classification', () => {
  it('classifies common garments', () => {
    expect(inferSlot('Lightweight Puffer Jacket')).toBe('outerwear');
    expect(inferSlot('High Rise Wide Leg Trousers')).toBe('bottom');
    expect(inferSlot('Cotton Turtleneck Top')).toBe('top');
    expect(inferSlot('Chunky White Sneakers')).toBe('footwear');
    expect(inferSlot('Niacinamide Face Serum')).toBe('beauty');
    expect(inferSlot('True Wireless Earbuds')).toBe('gadget');
  });

  it('resolves ambiguity toward the more specific family', () => {
    expect(inferSlot('Denim Jacket')).toBe('outerwear');
  });
});

describe('deduplication', () => {
  it('collapses the same product from several sources and keeps the authoritative one', () => {
    const merchant = makeProduct({ id: 'a', source: 'shopify_d2c', sourceLabel: 'Brand Store', dataOrigin: 'merchant_api', price: 1299, productUrl: 'https://brand.example/p/1' });
    const viaSearch = makeProduct({ id: 'b', source: 'myntra', sourceLabel: 'Myntra', dataOrigin: 'search_api', price: 1249, availability: 'unknown', productUrl: 'https://myntra.com/p/1' });

    const out = dedupeProducts([merchant, viaSearch]);
    expect(out).toHaveLength(1);
    expect(out[0].source).toBe('shopify_d2c');
    expect(out[0].alsoAvailableAt).toHaveLength(1);
    expect(out[0].alsoAvailableAt![0].sourceLabel).toBe('Myntra');
  });

  it('keeps genuinely different products apart', () => {
    const a = makeProduct({ id: 'a', title: 'Ribbed Knit Sweater' });
    const b = makeProduct({ id: 'b', title: 'Wide Leg Corduroy Trousers' });
    expect(dedupeProducts([a, b])).toHaveLength(2);
    expect(productKey(a)).not.toBe(productKey(b));
  });

  it('ignores marketing noise when matching titles', () => {
    const a = makeProduct({ id: 'a', title: 'Ribbed Knit Sweater' });
    const b = makeProduct({ id: 'b', title: 'Buy Ribbed Knit Sweater Online India — Best Price' });
    expect(dedupeProducts([a, b])).toHaveLength(1);
  });
});

describe('hard filters', () => {
  it('removes excluded brands', () => {
    const p = makeProduct({ brand: 'Zara' });
    expect(applyHardFilters([p], { excludeBrands: ['zara'] })).toHaveLength(0);
  });

  it('removes items only available in an avoided colour, but keeps multi-colour items', () => {
    const onlyBlack = makeProduct({ id: 'x', colors: ['black'] });
    const alsoBeige = makeProduct({ id: 'y', colors: ['black', 'beige'] });
    const out = applyHardFilters([onlyBlack, alsoBeige], { avoidColors: ['black'] });
    expect(out.map((p) => p.id)).toEqual(['y']);
  });

  it('enforces the price ceiling', () => {
    expect(applyHardFilters([makeProduct({ price: 4000 })], { maxPrice: 3000 })).toHaveLength(0);
  });

  it('drops alpha sizes the merchant says are unavailable', () => {
    const p = makeProduct({ sizes: ['S', 'M', 'L'], sizesInStock: ['S'] });
    expect(applyHardFilters([p], { size: 'M' })).toHaveLength(0);
    expect(applyHardFilters([p], { size: 'S' })).toHaveLength(1);
  });

  it('does not compare alpha sizes against numeric sizing', () => {
    const jeans = makeProduct({ sizes: ['26', '28', '30'], sizesInStock: ['26', '28'] });
    expect(applyHardFilters([jeans], { size: 'M' })).toHaveLength(1);
  });
});
