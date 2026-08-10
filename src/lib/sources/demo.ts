import type { DataOrigin, Product, ProductSearchQuery, ProductSource } from '../types';
import { nowIso, overlapScore, tokenize } from '../util';
import { inferSlot } from '../normalize/classify';

// ---------------------------------------------------------------------------
// DEMO SOURCE — seeded fixtures for offline UI work and deterministic tests.
//
// Every product here is flagged `dataOrigin: 'demo'`, carries a title prefixed
// with nothing misleading, and points at a non-merchant URL. The UI refuses to
// render demo products without a "Demo data" badge, and this source is only
// registered when VIBE_MODE=demo.
//
// These are NOT real products, real prices or real availability, and they are
// never mixed into live results.
// ---------------------------------------------------------------------------

type Seed = {
  title: string;
  brand: string;
  price: number;
  mrp?: number;
  slotText: string;
  colors: string[];
  sizes: string[];
  tags: string[];
};

const SEEDS: Seed[] = [
  { title: 'Lightweight Quilted Puffer Jacket', brand: 'Demo Outdoors', price: 1899, mrp: 3499, slotText: 'jacket puffer outerwear', colors: ['black', 'olive'], sizes: ['S','M','L','XL'], tags: ['travel','winter','layering'] },
  { title: 'Merino Blend Knit Sweater', brand: 'Demo Knitwear', price: 1249, mrp: 2199, slotText: 'sweater knit top', colors: ['beige', 'navy'], sizes: ['S','M','L'], tags: ['autumn','layering','minimal'] },
  { title: 'High Rise Wide Leg Trousers', brand: 'Demo Studio', price: 999, mrp: 1799, slotText: 'trousers wide leg bottom', colors: ['black', 'camel'], sizes: ['26','28','30','32'], tags: ['workwear','minimal'] },
  { title: 'Water Resistant Travel Shacket', brand: 'Demo Outdoors', price: 1599, slotText: 'jacket shacket outerwear', colors: ['sage'], sizes: ['S','M','L'], tags: ['rain','travel'] },
  { title: 'Cotton Turtleneck Full Sleeve Top', brand: 'Demo Basics', price: 749, mrp: 1099, slotText: 'turtleneck top full sleeve', colors: ['white', 'black'], sizes: ['XS','S','M','L'], tags: ['layering','basic'] },
  { title: 'Chunky Sole White Sneakers', brand: 'Demo Kicks', price: 1799, mrp: 2999, slotText: 'sneakers shoes footwear', colors: ['white'], sizes: ['4','5','6','7','8'], tags: ['walking','casual'] },
  { title: 'Ribbed Wool Blend Scarf', brand: 'Demo Knitwear', price: 599, slotText: 'scarf muffler accessory', colors: ['grey', 'mustard'], sizes: ['Free Size'], tags: ['winter','accessory'] },
  { title: 'Straight Fit Stretch Jeans', brand: 'Demo Denim', price: 1349, mrp: 2299, slotText: 'jeans denim bottom', colors: ['blue'], sizes: ['26','28','30','32','34'], tags: ['casual','everyday'] },
  { title: 'Oil Free Gel Moisturiser', brand: 'Demo Skin', price: 449, mrp: 599, slotText: 'moisturiser skincare beauty', colors: [], sizes: ['50ml'], tags: ['oily skin','lightweight'] },
  { title: '10% Niacinamide Face Serum', brand: 'Demo Skin', price: 549, mrp: 749, slotText: 'serum skincare beauty', colors: [], sizes: ['30ml'], tags: ['acne','oily skin'] },
  { title: 'Gentle Foaming Face Wash', brand: 'Demo Skin', price: 349, slotText: 'face wash cleanser beauty', colors: [], sizes: ['100ml'], tags: ['daily','gentle'] },
  { title: 'Matte Finish Sunscreen SPF 50', brand: 'Demo Skin', price: 499, mrp: 649, slotText: 'sunscreen spf beauty', colors: [], sizes: ['50g'], tags: ['no white cast','oily skin'] },
  { title: 'True Wireless Earbuds 40H', brand: 'Demo Audio', price: 1299, mrp: 3999, slotText: 'earbuds tws gadget', colors: ['black'], sizes: [], tags: ['bluetooth','gift'] },
  { title: 'Cabin Size Hard Shell Trolley', brand: 'Demo Travel', price: 2999, mrp: 5999, slotText: 'luggage trolley bag', colors: ['navy'], sizes: ['55cm'], tags: ['travel','cabin'] },
];

function toProduct(seed: Seed, index: number): Product {
  return {
    id: `demo:${index}`,
    source: 'demo',
    sourceLabel: 'Demo data',
    title: seed.title,
    brand: seed.brand,
    images: [],
    price: seed.price,
    mrp: seed.mrp,
    discountPercent: seed.mrp ? Math.round(((seed.mrp - seed.price) / seed.mrp) * 100) : undefined,
    currency: 'INR',
    productUrl: `https://example.invalid/demo/${index}`,
    slot: inferSlot(seed.slotText),
    colors: seed.colors,
    sizes: seed.sizes,
    sizesInStock: seed.sizes,
    availability: 'unknown',
    tags: seed.tags,
    description: 'Seeded demo product — not a real listing.',
    lastCheckedAt: nowIso(),
    dataOrigin: 'demo',
    listing: 'ORGANIC',
  };
}

export class DemoSource implements ProductSource {
  readonly id = 'demo';
  readonly label = 'Demo data';
  readonly origin: DataOrigin = 'demo';

  isConfigured(): boolean {
    return true;
  }

  async search(query: ProductSearchQuery): Promise<Product[]> {
    const q = tokenize(query.text);
    return SEEDS.map(toProduct)
      .map((p) => ({ p, score: overlapScore(q, tokenize(`${p.title} ${(p.tags ?? []).join(' ')} ${p.slot ?? ''}`)) + (query.slot && p.slot === query.slot ? 0.4 : 0) }))
      .filter((x) => x.score > 0.2)
      .sort((a, b) => b.score - a.score)
      .slice(0, query.limit)
      .map((x) => ({ ...x.p, lastCheckedAt: nowIso() }));
  }
}
