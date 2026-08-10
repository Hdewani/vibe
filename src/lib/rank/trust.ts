import { brandByHost } from '../sources/catalog';
import type { Product, TrustResult } from '../types';

// ---------------------------------------------------------------------------
// Brand / product trust score.
//
// Built only from signals we actually hold. If fewer than three independent
// signals are available the score is null and the UI shows
// "Trust data unavailable" — we never manufacture a number to fill the badge.
// ---------------------------------------------------------------------------

type Factor = { label: string; value: string; weight: number; points: number };

export function trustScore(p: Product): TrustResult {
  const factors: Factor[] = [];

  // 1. Where the data came from.
  if (p.dataOrigin === 'merchant_api') {
    factors.push({ label: 'Data source', value: 'Direct from the merchant’s own product feed', weight: 0.25, points: 1 });
  } else if (p.dataOrigin === 'affiliate_feed') {
    factors.push({ label: 'Data source', value: 'Affiliate product feed', weight: 0.25, points: 0.85 });
  } else if (p.dataOrigin === 'search_api') {
    factors.push({ label: 'Data source', value: 'Public listing via search index', weight: 0.25, points: 0.6 });
  }

  // 2. Merchant legitimacy — a known storefront in our registry, or a
  //    marketplace we recognise.
  let host = '';
  try {
    host = new URL(p.productUrl).host;
  } catch {
    /* ignore */
  }
  const known = brandByHost(host);
  const marketplace = /myntra|nykaa|ajio|amazon\.in|flipkart|tatacliq/.test(host);
  if (known) {
    factors.push({
      label: 'Merchant',
      value: `${known.label} — verified brand storefront`,
      weight: 0.2,
      points: known.tier === 'established' ? 1 : 0.8,
    });
  } else if (marketplace) {
    factors.push({ label: 'Merchant', value: 'Established Indian marketplace', weight: 0.2, points: 0.9 });
  }

  // 3. Reviews — volume matters more than a bare average.
  if (p.rating !== undefined && p.reviewCount !== undefined) {
    const volume = Math.min(1, Math.log10(Math.max(1, p.reviewCount)) / 3);
    factors.push({
      label: 'Reviews',
      value: `${p.rating.toFixed(1)}★ from ${p.reviewCount.toLocaleString('en-IN')} reviews`,
      weight: 0.2,
      points: (p.rating / 5) * 0.6 + volume * 0.4,
    });
  } else if (p.rating !== undefined) {
    factors.push({ label: 'Reviews', value: `${p.rating.toFixed(1)}★ (review count unknown)`, weight: 0.1, points: p.rating / 5 });
  }

  // 4. Live availability — a merchant that publishes real stock state.
  if (p.availability === 'in_stock' || p.availability === 'out_of_stock') {
    factors.push({
      label: 'Stock data',
      value: p.availability === 'in_stock' ? 'Live stock confirmed by merchant' : 'Merchant reports out of stock',
      weight: 0.15,
      points: p.availability === 'in_stock' ? 1 : 0.5,
    });
  }

  // 5. Listing completeness.
  const complete = [p.images.length > 0, Boolean(p.description), Boolean(p.sizes?.length), Boolean(p.brand), Boolean(p.mrp)];
  const completeness = complete.filter(Boolean).length / complete.length;
  if (completeness >= 0.4) {
    factors.push({
      label: 'Listing quality',
      value: `${Math.round(completeness * 100)}% of key product fields published`,
      weight: 0.1,
      points: completeness,
    });
  }

  // 6. Pricing plausibility.
  if (p.mrp && p.mrp > p.price) {
    const discount = (p.mrp - p.price) / p.mrp;
    factors.push({
      label: 'Pricing',
      value: discount > 0.85 ? 'Unusually deep discount — verify on the merchant site' : `${Math.round(discount * 100)}% off published MRP`,
      weight: 0.1,
      points: discount > 0.85 ? 0.3 : 0.9,
    });
  }

  if (factors.length < 3) {
    return { score: null, factors: factors.map(({ label, value, weight }) => ({ label, value, weight })), signalCount: factors.length };
  }

  const totalWeight = factors.reduce((s, f) => s + f.weight, 0);
  const score = factors.reduce((s, f) => s + f.points * f.weight, 0) / totalWeight;

  return {
    score: Math.round(score * 100) / 10, // 0..10, one decimal
    factors: factors.map(({ label, value, weight }) => ({ label, value, weight })),
    signalCount: factors.length,
  };
}
