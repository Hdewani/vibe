import type { DataOrigin, Product } from '../types';
import { tokenize, unique } from '../util';

// ---------------------------------------------------------------------------
// Cross-source deduplication.
//
// The same product often surfaces from several sources (a D2C feed plus a
// marketplace listing plus an affiliate link). We collapse those into one card
// and keep the best option, recording the alternatives so the product modal can
// show "also available at".
// ---------------------------------------------------------------------------

const NOISE = new Set([
  'buy','online','india','shop','official','store','new','latest','best','price','sale',
  'combo','pack','set','for','men','women','mens','womens','unisex','free','shipping',
]);

/** A stable signature for "the same product, wherever it came from". */
export function productKey(p: Product): string {
  const brand = (p.brand ?? p.sourceLabel ?? '').toLowerCase().replace(/[^a-z0-9]/g, '');
  const title = tokenize(p.title)
    .filter((t) => !NOISE.has(t))
    .slice(0, 6)
    .sort()
    .join('-');
  return `${brand}|${title}`;
}

const ORIGIN_RANK: Record<DataOrigin, number> = {
  merchant_api: 3,
  affiliate_feed: 2,
  search_api: 1,
  demo: 0,
};

/** Higher is better: authoritative data first, then completeness, then price. */
function quality(p: Product): number {
  let q = ORIGIN_RANK[p.dataOrigin] * 100;
  if (p.images.length) q += 20;
  if (p.availability === 'in_stock') q += 15;
  if (p.sizes?.length) q += 8;
  if (p.rating !== undefined) q += 6;
  if (p.mrp) q += 4;
  if (p.description) q += 2;
  return q;
}

export function dedupeProducts(products: Product[]): Product[] {
  const groups = new Map<string, Product[]>();
  for (const p of products) {
    // Exact URL duplicates collapse first.
    const key = productKey(p);
    const arr = groups.get(key);
    if (arr) arr.push(p);
    else groups.set(key, [p]);
  }

  const out: Product[] = [];
  for (const group of groups.values()) {
    const byUrl = new Map<string, Product>();
    for (const p of group) {
      const existing = byUrl.get(p.productUrl);
      if (!existing || quality(p) > quality(existing)) byUrl.set(p.productUrl, p);
    }
    const candidates = [...byUrl.values()];

    const winner = candidates.reduce((best, p) => {
      const dq = quality(p) - quality(best);
      if (dq !== 0) return dq > 0 ? p : best;
      return p.price < best.price ? p : best;
    });

    const others = candidates
      .filter((p) => p.productUrl !== winner.productUrl)
      .map((p) => ({ sourceLabel: p.sourceLabel, price: p.price, productUrl: p.affiliateUrl ?? p.productUrl }));

    const otherProducts = candidates.filter((p) => p.productUrl !== winner.productUrl);

    out.push({
      ...winner,
      // Carry over the richest slot/spec info from the group.
      slot: winner.slot ?? candidates.find((c) => c.slot)?.slot,
      foundForSpec: winner.foundForSpec ?? candidates.find((c) => c.foundForSpec)?.foundForSpec,
      // Prefer any delivery/return facts published by ANY of the listings —
      // still only real data, just pooled across the merchants that shared it.
      deliveryEstimate: winner.deliveryEstimate ?? candidates.find((c) => c.deliveryEstimate)?.deliveryEstimate,
      returnPolicy: winner.returnPolicy ?? candidates.find((c) => c.returnPolicy)?.returnPolicy,
      alsoAvailableAt: others.length ? others : undefined,
      alsoAvailableAtProducts: otherProducts.length ? otherProducts : undefined,
    });
  }
  return out;
}

/** Removes products that violate hard user constraints. Deterministic. */
export function applyHardFilters(
  products: Product[],
  opts: {
    excludeBrands?: string[];
    avoidColors?: string[];
    maxPrice?: number;
    minPrice?: number;
    size?: string;
    excludeSources?: string[];
    excludeIds?: string[];
  },
): Product[] {
  const excludeBrands = (opts.excludeBrands ?? []).map((b) => b.toLowerCase());
  const avoidColors = (opts.avoidColors ?? []).map((c) => c.toLowerCase());
  const excludeSources = (opts.excludeSources ?? []).map((s) => s.toLowerCase());
  const excludeIds = new Set(opts.excludeIds ?? []);

  return products.filter((p) => {
    if (excludeIds.has(p.id)) return false;
    if (excludeSources.includes(p.source.toLowerCase())) return false;

    const brandHay = `${p.brand ?? ''} ${p.sourceLabel}`.toLowerCase();
    if (excludeBrands.some((b) => brandHay.includes(b))) return false;

    if (avoidColors.length) {
      const colorHay = unique([...(p.colors ?? []).map((c) => c.toLowerCase()), ...tokenize(p.title)]).join(' ');
      // Only exclude when the product is *only* available in avoided colours.
      const declared = (p.colors ?? []).map((c) => c.toLowerCase());
      if (declared.length) {
        const remaining = declared.filter((c) => !avoidColors.some((a) => c.includes(a)));
        if (!remaining.length) return false;
      } else if (avoidColors.some((a) => new RegExp(`\\b${a}\\b`).test(colorHay))) {
        return false;
      }
    }

    if (opts.maxPrice !== undefined && p.price > opts.maxPrice) return false;
    if (opts.minPrice !== undefined && p.price < opts.minPrice) return false;

    if (opts.size && p.sizes?.length) {
      const want = opts.size.toUpperCase();
      const stock = (p.sizesInStock ?? p.sizes).map((s) => s.toUpperCase());
      // Numeric sizing (waist, shoe) is not comparable to alpha sizing — skip.
      const isAlpha = /^(XXS|XS|S|M|L|XL|XXL|XXXL|2XL|3XL)$/.test(want);
      const hasAlpha = stock.some((s) => /^(XXS|XS|S|M|L|XL|XXL|XXXL|2XL|3XL)$/.test(s));
      if (isAlpha && hasAlpha && !stock.includes(want)) return false;
    }

    return true;
  });
}
