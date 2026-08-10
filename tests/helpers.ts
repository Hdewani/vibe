import type { DataOrigin, Product, ProductSearchQuery, ProductSource } from '../src/lib/types';

export function makeProduct(overrides: Partial<Product> = {}): Product {
  return {
    id: overrides.id ?? `test:${Math.random().toString(36).slice(2)}`,
    source: 'shopify_d2c',
    sourceLabel: 'Test Brand',
    title: 'Ribbed Knit Sweater',
    brand: 'Test Brand',
    images: ['https://cdn.example.com/a.jpg'],
    price: 1299,
    mrp: 1999,
    discountPercent: 35,
    currency: 'INR',
    productUrl: 'https://testbrand.example/products/ribbed-knit-sweater',
    slot: 'top',
    colors: ['beige'],
    sizes: ['S', 'M', 'L'],
    sizesInStock: ['S', 'M'],
    availability: 'in_stock',
    tags: ['knit', 'layering'],
    lastCheckedAt: new Date().toISOString(),
    dataOrigin: 'merchant_api' as DataOrigin,
    listing: 'ORGANIC',
    ...overrides,
  };
}

/** A source that returns fixed products — used to test the pipeline offline. */
export class FakeSource implements ProductSource {
  readonly origin: DataOrigin = 'merchant_api';
  calls: ProductSearchQuery[] = [];

  constructor(
    readonly id: string,
    readonly label: string,
    private readonly products: Product[],
    private readonly behaviour: 'ok' | 'throw' | 'hang' | 'empty' = 'ok',
  ) {}

  isConfigured() {
    return true;
  }

  async search(query: ProductSearchQuery): Promise<Product[]> {
    this.calls.push(query);
    if (this.behaviour === 'throw') throw new Error(`${this.label} is down`);
    if (this.behaviour === 'hang') await new Promise((r) => setTimeout(r, 60000));
    if (this.behaviour === 'empty') return [];
    return this.products.map((p) => ({
      ...p,
      id: `${this.id}:${p.id}`,
      source: this.id,
      sourceLabel: this.label,
      slot: p.slot ?? query.slot,
    }));
  }
}
